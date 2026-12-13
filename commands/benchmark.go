package commands

import (
	"app/actions"
	"app/jobs"
	"app/models"
	"app/services"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"go.laravel.com/console"
	"image/jpeg"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"time"
)

type Benchmark struct {
	live, resume                    bool
	ceiling, input, output, maximum float64
	report, group                   string
}

func (*Benchmark) Name() string { return "planner:benchmark" }
func (*Benchmark) Description() string {
	return "Evaluate frozen synthetic plans offline or run the bounded GPT-4.1 pilot"
}
func (b *Benchmark) Flags(f *flag.FlagSet) {
	f.BoolVar(&b.live, "live", false, "Explicitly allow the eight-case synthetic pilot")
	f.BoolVar(&b.resume, "resume", false, "Resume a matching checkpoint")
	f.Float64Var(&b.ceiling, "budget", 0, "Maximum pilot USD (up to 5)")
	f.Float64Var(&b.maximum, "max-request", .4, "USD held before every call")
	f.Float64Var(&b.input, "input-price", 2, "USD per million input tokens")
	f.Float64Var(&b.output, "output-price", 8, "USD per million output tokens")
	f.StringVar(&b.report, "report", "", "New private JSON file (required for live and resume)")
	f.StringVar(&b.group, "group", "all", "pilot, development, held-out, difficult or all")
}

type labels struct {
	ID         int            `json:"id"`
	Group      string         `json:"group"`
	Hash       string         `json:"hash"`
	Purpose    string         `json:"purpose"`
	Format     string         `json:"format"`
	Polygons   [][][2]float64 `json:"polygons"`
	Adjacency  [][2]int       `json:"adjacency"`
	Entrances  []int          `json:"entrances"`
	Dimensions []float64      `json:"dimensions"`
}
type fixture struct {
	jobs.Recognition
	labels
	Data []byte
}
type attempt struct {
	Stage   string  `json:"stage"`
	Model   string  `json:"model"`
	Attempt int     `json:"attempt"`
	Seconds float64 `json:"seconds"`
	Input   int     `json:"input"`
	Output  int     `json:"output"`
	USD     float64 `json:"usd"`
	Status  string  `json:"status"`
}
type sample struct {
	labels
	Source   []byte          `json:"source"`
	Truth    models.Plan     `json:"truth"`
	Draft    *models.Plan    `json:"draft"`
	Furnish  bool            `json:"furnish"`
	Requests []attempt       `json:"requests"`
	Seconds  float64         `json:"seconds"`
	Metrics  json.RawMessage `json:"metrics"`
}
type run struct {
	Version  int       `json:"version"`
	Mode     string    `json:"mode"`
	Model    string    `json:"model"`
	Group    string    `json:"group"`
	Created  time.Time `json:"created"`
	Cases    []sample  `json:"cases"`
	Budget   float64   `json:"budget"`
	Spent    float64   `json:"spent"`
	Input    float64   `json:"inputPrice"`
	Output   float64   `json:"outputPrice"`
	Maximum  float64   `json:"maximum"`
	Stopped  bool      `json:"stopped"`
	Complete bool      `json:"complete"`
}
type checkpoint struct {
	Report       run
	Hashes       []string
	Pending      []attempt
	Architecture *jobs.Recognition
	Furniture    *jobs.Recognition
}

func atomicJSON(path string, data any) error {
	if path == "" {
		return nil
	}
	f, e := os.CreateTemp(filepath.Dir(path), ".planner-*")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(data)
	if e == nil {
		e = f.Sync()
	}
	closeErr := f.Close()
	if e != nil {
		return e
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

var exhausted = errors.New("pilot budget exhausted")

func (cp *checkpoint) runner(path string, fatal *error) jobs.RequestRunner {
	return func(stage string, send func(*jobs.Usage) (*jobs.Recognition, error)) (*jobs.Recognition, error) {
		r := &cp.Report
		cached := &cp.Architecture
		limit := 2
		if stage == "furniture" {
			cached = &cp.Furniture
			limit = 1
		}
		if *cached != nil {
			return *cached, nil
		}
		start := 1
		for _, a := range cp.Pending {
			if a.Stage == stage {
				// An interruption after dispatch has an unknown outcome. Never replay that request.
				if a.Status == "unknown" {
					return nil, errors.New("unconfirmed response")
				}
				start++
			}
		}
		for n := start; n <= limit; n++ {
			if r.Stopped || r.Spent+r.Maximum > r.Budget {
				r.Stopped = true
				return nil, exhausted
			}
			a := attempt{Stage: stage, Model: r.Model, Attempt: n, USD: r.Maximum, Status: "unknown"}
			cp.Pending = append(cp.Pending, a)
			r.Spent += r.Maximum
			if e := atomicJSON(path, cp); e != nil {
				*fatal = e
				return nil, e
			}
			begin := time.Now()
			var u jobs.Usage
			result, e := send(&u)
			a.Seconds = time.Since(begin).Seconds()
			a.Input = u.Input
			a.Output = u.Output
			if u.Input > 0 && u.Output > 0 {
				a.USD = (float64(u.Input)*r.Input + float64(u.Output)*r.Output) / 1e6
				r.Spent += a.USD - r.Maximum
			}
			a.Status = "failed"
			if e == nil {
				a.Status = "ok"
				*cached = result
			}
			if a.USD > r.Maximum {
				r.Stopped = true
			}
			cp.Pending[len(cp.Pending)-1] = a
			if err := atomicJSON(path, cp); err != nil {
				*fatal = err
				return nil, err
			}
			if e == nil || r.Stopped {
				return result, e
			}
		}
		return nil, errors.New("provider attempts failed")
	}
}
func pilot(id int) bool { return id < 40 && (id%10 == 1 || id%10 == 4) }
func (b *Benchmark) validate(cfg *services.Services) error {
	switch b.group {
	case "all", "development", "held-out", "difficult", "pilot":
	default:
		return errors.New("unknown group")
	}
	if (b.resume || b.live) && b.report == "" {
		return errors.New("report path required")
	}
	if !b.live {
		return nil
	}
	if b.group != "pilot" || cfg.Model != "gpt-4.1" || cfg.OpenAI == "" || !(b.input >= 2 && b.output >= 8 && b.maximum >= (131072*b.input+16384*b.output)/1e6 && b.ceiling >= b.maximum && b.ceiling <= 5) {
		return errors.New("live evaluation requires GPT-4.1 credentials, --group=pilot, verified rates, a conservative call allowance and a budget of at most $5")
	}
	return nil
}
func (f fixture) reference(ratio float64) models.Plan {
	p := models.Plan{Version: 2, Name: f.Purpose, Units: "m", Height: 2.8, Rooms: map[string]models.Finish{}, Items: []models.Item{}, Openings: []models.Opening{}, Reference: &models.Reference{Width: f.Width, Height: f.Width * ratio, Opacity: .45}}
	for i, w := range f.Walls {
		p.Walls = append(p.Walls, models.Wall{ID: fmt.Sprint("w", i), A: models.Point{X: w.X1, Y: w.Y1}, B: models.Point{X: w.X2, Y: w.Y2}, Width: w.Thickness, Color: "#234b43", Height: 2.8})
	}
	for i, o := range f.Openings {
		p.Openings = append(p.Openings, models.Opening{ID: fmt.Sprint("o", i), Wall: fmt.Sprint("w", o.Wall), Kind: o.Kind, At: o.At, Width: o.Width, Height: 2.1})
	}
	return p
}
func (b *Benchmark) Run(ctx context.Context, c *console.Console) error {
	cfg := services.From(ctx)
	if e := b.validate(cfg); e != nil {
		return e
	}
	path := ""
	if b.report != "" {
		path = b.report + ".checkpoint"
		if !b.resume {
			for _, file := range []string{b.report, path} {
				if _, e := os.Lstat(file); !os.IsNotExist(e) {
					return errors.New("report exists, use --resume or a new file")
				}
			}
		}
	}
	if b.live {
		dir, e := os.UserConfigDir()
		if e != nil {
			return e
		}
		dir = filepath.Join(dir, "Planner", "pilot-v2")
		if e = os.MkdirAll(dir, 0700); e != nil {
			return e
		}
		path = filepath.Join(dir, "checkpoint.json")
		unlock, e := lockPilot(dir)
		if e != nil {
			return e
		}
		defer unlock()
		if _, e = os.Lstat(path); !b.resume && !os.IsNotExist(e) {
			return errors.New("pilot already started, use --resume")
		}
	}
	cmd := exec.CommandContext(ctx, "node", "scripts/benchmark.mjs")
	cmd.Stderr = os.Stderr
	raw, e := cmd.Output()
	if e != nil {
		return e
	}
	var fixtures []fixture
	var hashes []string
	for _, line := range bytes.Split(bytes.TrimSpace(raw), []byte("\n")) {
		var f fixture
		if e = json.Unmarshal(line, &f); e != nil {
			return e
		}
		if b.group != "all" && b.group != f.Group && !(b.group == "pilot" && pilot(f.ID)) {
			continue
		}
		fixtures = append(fixtures, f)
		hashes = append(hashes, f.Hash)
	}
	if len(fixtures) == 0 || b.group == "pilot" && len(fixtures) != 8 {
		return errors.New("incomplete fixture set")
	}
	mode := "simulated"
	if b.live {
		mode = "live"
	}
	cp := checkpoint{Report: run{Version: 2, Mode: mode, Model: cfg.Model, Group: b.group, Created: time.Now().UTC(), Input: b.input, Output: b.output, Maximum: b.maximum, Budget: b.ceiling}, Hashes: hashes}
	r := &cp.Report
	if b.resume {
		data, e := os.ReadFile(path)
		if e != nil {
			return e
		}
		if e = json.Unmarshal(data, &cp); e != nil {
			return e
		}
		if len(r.Cases) > len(fixtures) || r.Spent < 0 || r.Version != 2 || r.Mode != mode || r.Group != b.group || r.Model != cfg.Model || r.Input != b.input || r.Output != b.output || r.Maximum != b.maximum || r.Budget != b.ceiling || !slices.Equal(hashes, cp.Hashes) {
			return errors.New("checkpoint configuration or fixture mismatch")
		}
	}
	if b.resume {
		if previous, err := os.ReadFile(b.report); err == nil {
			var old run
			if json.Unmarshal(previous, &old) != nil || old.Version != r.Version || !old.Created.Equal(r.Created) || old.Model != r.Model || old.Mode != r.Mode {
				return errors.New("refusing to overwrite an unrelated file")
			}
		} else if !os.IsNotExist(err) {
			return err
		}
	}
	for _, f := range fixtures[len(r.Cases):] {
		if r.Stopped && len(cp.Pending) == 0 {
			break
		}
		img, e := jpeg.DecodeConfig(bytes.NewReader(f.Data))
		if e != nil {
			return e
		}
		ratio := float64(img.Height) / float64(img.Width)
		s := sample{labels: f.labels, Truth: f.reference(ratio), Source: f.Data, Furnish: f.ID%2 == 0, Requests: []attempt{}}
		task := actions.Generation{Purpose: f.Purpose, Furnish: s.Furnish}
		start := time.Now()
		for _, prev := range cp.Pending {
			s.Seconds += prev.Seconds
		}
		if b.live {
			var fatal error
			s.Draft, _, e = jobs.RecognizeWith(ctx, task, f.Data, cp.runner(path, &fatal))
			if fatal != nil {
				return fatal
			}
			if errors.Is(e, exhausted) && len(cp.Pending) == 0 {
				break
			}
			s.Requests = append(s.Requests, cp.Pending...)
		} else {
			f.Walls[1].X1 += .012
			if f.ID == 47 {
				f.Openings = append(f.Openings[:1], f.Openings[2:]...)
			}
			s.Draft = f.Plan(task, ratio)
			if s.Furnish && s.Draft != nil {
				s.Draft.Items = append(s.Draft.Items, models.Item{ID: "test", Kind: "Chair", Point: models.Point{X: 3, Y: 3}, Width: .5, Depth: .5, Height: 1, Color: "#855326", Suggested: true})
			}
		}
		if s.Draft != nil {
			_, count, area := actions.Preview(s.Draft)
			if count == 0 || area < 1 {
				s.Draft = nil
			}
		}
		s.Seconds += time.Since(start).Seconds()
		r.Cases = append(r.Cases, s)
		cp.Pending = nil
		cp.Architecture = nil
		cp.Furniture = nil
		if e = atomicJSON(path, cp); e != nil {
			return e
		}
	}
	r.Complete = len(r.Cases) == len(fixtures) && !r.Stopped
	if e = atomicJSON(path, cp); e != nil {
		return e
	}
	return scoreReport(ctx, c, r, b.report)
}
func scoreReport(ctx context.Context, c *console.Console, r *run, path string) error {
	raw, e := json.Marshal(r)
	if e != nil {
		return e
	}
	cmd := exec.CommandContext(ctx, "node", "scripts/score.mjs")
	cmd.Stdin = bytes.NewReader(raw)
	cmd.Stderr = os.Stderr
	data, e := cmd.Output()
	if e != nil {
		return e
	}
	var results []json.RawMessage
	if e = json.Unmarshal(data, &results); e != nil || len(results) != len(r.Cases) {
		return errors.New("invalid score response")
	}
	passed := 0
	for i, m := range results {
		r.Cases[i].Metrics = m
		var s struct{ Usable bool }
		if e = json.Unmarshal(m, &s); e != nil {
			return e
		}
		if s.Usable {
			passed++
		}
	}
	c.Line(fmt.Sprintf("%s · %d/%d architecture checks passed · $%.4f charged or held · complete %t", r.Mode, passed, len(results), r.Spent, r.Complete))
	if path == "" {
		data, e = json.Marshal(r)
		if e != nil {
			return e
		}
		c.Line(string(data))
		return nil
	}
	return atomicJSON(path, r)
}
