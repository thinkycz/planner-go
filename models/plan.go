package models

import (
	"bytes"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"image/jpeg"
	"math"
	"regexp"
	"sort"
	"strings"
)

type Coating struct {
	Material  string   `json:"material"`
	Tint      string   `json:"tint,omitempty"`
	Repeat    float64  `json:"repeat,omitempty"`
	Rotation  float64  `json:"rotation,omitempty"`
	Roughness *float64 `json:"roughness,omitempty"`
	Metal     *float64 `json:"metal,omitempty"`
}
type Viewpoint struct {
	ID   string `json:"id,omitempty"`
	Name string `json:"name,omitempty"`
	Point
	Yaw   float64 `json:"yaw"`
	Pitch float64 `json:"pitch"`
}

func (c *Coating) valid() bool {
	return c == nil || (len(c.Material) < 32 && (c.Tint == "" || color.MatchString(c.Tint)) && c.Repeat >= 0 && c.Repeat <= 20 && (c.Roughness == nil || *c.Roughness >= 0 && *c.Roughness <= 1) && (c.Metal == nil || *c.Metal >= 0 && *c.Metal <= 1))
}

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}
type Wall struct {
	Start string   `json:"start,omitempty"`
	End   string   `json:"end,omitempty"`
	Left  *Coating `json:"left,omitempty"`
	Right *Coating `json:"right,omitempty"`

	ID     string  `json:"id"`
	A      Point   `json:"a"`
	B      Point   `json:"b"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	Color  string  `json:"color"`
}
type Opening struct {
	Hinge bool     `json:"hinge,omitempty"`
	Swing *float64 `json:"swing,omitempty"`

	ID     string  `json:"id"`
	Wall   string  `json:"wall"`
	Kind   string  `json:"kind"`
	At     float64 `json:"at"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	Sill   float64 `json:"sill"`
}
type Item struct {
	Group   string   `json:"group,omitempty"`
	Locked  bool     `json:"locked,omitempty"`
	Variant string   `json:"variant,omitempty"`
	Coating *Coating `json:"coating,omitempty"`

	Point
	ID        string  `json:"id"`
	Kind      string  `json:"kind"`
	Width     float64 `json:"width"`
	Depth     float64 `json:"depth"`
	Height    float64 `json:"height"`
	Angle     float64 `json:"angle"`
	Color     string  `json:"color"`
	Suggested bool    `json:"suggested"`
}
type Finish struct {
	FloorFinish   *Coating `json:"floorFinish,omitempty"`
	CeilingFinish *Coating `json:"ceilingFinish,omitempty"`

	Surface string `json:"surface,omitempty"`
	Name    string `json:"name"`
	Floor   string `json:"floor"`
	Ceiling string `json:"ceiling"`
}
type Reference struct {
	Src     string  `json:"src"`
	Width   float64 `json:"width"`
	Height  float64 `json:"height"`
	Opacity float64 `json:"opacity"`
}
type ClearanceGuide struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Points  []Point `json:"points"`
	Width   float64 `json:"width"`
	Visible bool    `json:"visible"`
}
type ReviewSettings struct {
	Preset       string   `json:"preset"`
	DefaultWidth float64  `json:"defaultWidth"`
	Dismissed    []string `json:"dismissed"`
}
type Plan struct {
	TourStart       string           `json:"tourStart,omitempty"`
	TourMode        string           `json:"tourMode,omitempty"`
	Diagnostics     []Diagnostic     `json:"diagnostics,omitempty"`
	ClearanceGuides []ClearanceGuide `json:"clearanceGuides,omitempty"`
	ReviewSettings  *ReviewSettings  `json:"reviewSettings,omitempty"`
	Unit            string           `json:"unit,omitempty"`
	Centerlines     bool             `json:"centerlines,omitempty"`
	HideObjects     bool             `json:"hideObjects,omitempty"`
	HideDims        bool             `json:"hideDims,omitempty"`
	Views           []Viewpoint      `json:"views,omitempty"`

	Version   int               `json:"version"`
	Units     string            `json:"units"`
	Name      string            `json:"name"`
	Elevation float64           `json:"elevation"`
	Height    float64           `json:"height"`
	Walls     []Wall            `json:"walls"`
	Openings  []Opening         `json:"openings"`
	Items     []Item            `json:"items"`
	Rooms     map[string]Finish `json:"rooms"`
	Estimated bool              `json:"estimated"`
	AI        bool              `json:"ai"`
	Reference *Reference        `json:"reference,omitempty"`
}

//go:embed catalog.json
var definitions []byte
var Catalog = func() string {
	var entries map[string]json.RawMessage
	if err := json.Unmarshal(definitions, &entries); err != nil {
		panic(err)
	}
	names := []string{}
	for k := range entries {
		names = append(names, k)
	}
	sort.Strings(names)
	return strings.Join(names, " ")
}()

var ValidID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")
var color = regexp.MustCompile("^#[a-fA-F0-9]{6}$")

func (a Point) Distance(b Point) float64 { return math.Hypot(a.X-b.X, a.Y-b.Y) }
func (p Plan) Valid() bool {
	if len(p.Diagnostics) > 2000 {
		return false
	}
	for _, d := range p.Diagnostics {
		if !ValidID.MatchString(d.ID) || (d.Target != nil && (math.Abs(d.Target.X) > 2000 || math.Abs(d.Target.Y) > 2000)) || len(d.Kind) > 32 || math.Abs(d.X) > 2000 || math.Abs(d.Y) > 2000 {
			return false
		}
	}
	if (p.Version != 1 && p.Version != 2) || p.Units != "m" || len(p.Name) > 256 || p.Height < 1 || p.Height > 30 || p.Elevation != 0 || p.Walls == nil || p.Openings == nil || p.Items == nil || p.Rooms == nil || len(p.Walls) > 500 || len(p.Items) > 1000 || len(p.Openings) > 1000 || len(p.Rooms) > 1000 {
		return false
	}
	if r := p.Reference; r != nil && (r.Width <= 0 || r.Height <= 0 || r.Width > 2000 || r.Height > 2000 || r.Opacity < 0 || r.Opacity > 1) {
		return false
	}
	if len(p.Views) > 30 || p.Unit != "" && p.Unit != "m" && p.Unit != "cm" && p.Unit != "mm" {
		return false
	}
	if p.TourMode != "" && p.TourMode != "Interior" && p.TourMode != "Walk" {
		return false
	}
	views := map[string]bool{}
	for _, v := range p.Views {
		if len([]rune(v.Name)) > 80 || v.ID != "" && (!ValidID.MatchString(v.ID) || views[v.ID]) {
			return false
		}
		views[v.ID] = true
		if math.Abs(v.X) > 2000 || math.Abs(v.Y) > 2000 || math.Abs(v.Pitch) > 1.6 {
			return false
		}
	}
	if p.TourStart != "" && !views[p.TourStart] {
		return false
	}
	nodes := map[string]Point{}
	seen := map[string]bool{}
	unique := func(id string) bool {
		if seen[id] || !ValidID.MatchString(id) {
			return false
		}
		seen[id] = true
		return true
	}
	valid := func(a Point) bool { return math.Abs(a.X) <= 2000 && math.Abs(a.Y) <= 2000 }
	if len(p.ClearanceGuides) > 100 {
		return false
	}
	for _, g := range p.ClearanceGuides {
		if !unique(g.ID) || len(g.Name) > 256 || len(g.Points) < 2 || len(g.Points) > 100 || g.Width < 0.05 || g.Width > 100 {
			return false
		}
		for j, q := range g.Points {
			if !valid(q) || j > 0 && q.Distance(g.Points[j-1]) < 0.001 {
				return false
			}
		}
	}
	if s := p.ReviewSettings; s != nil {
		if s.Preset != "home" && s.Preset != "shop" && s.Preset != "custom" || s.DefaultWidth < 0.05 || s.DefaultWidth > 100 || len(s.Dismissed) > 1000 {
			return false
		}
		for _, key := range s.Dismissed {
			if !ValidID.MatchString(key) {
				return false
			}
		}
	}
	walls := map[string]Wall{}
	for _, w := range p.Walls {
		if !unique(w.ID) || !valid(w.A) || !valid(w.B) || w.A.Distance(w.B) < .009999 || w.Height <= 0 || w.Height > 30 || w.Width <= 0 || w.Width > 10 || !color.MatchString(w.Color) {
			return false
		}
		if !w.Left.valid() || !w.Right.valid() {
			return false
		}
		for _, endpoint := range []struct {
			id string
			pt Point
		}{{w.Start, w.A}, {w.End, w.B}} {
			if endpoint.id == "" {
				continue
			}
			if !ValidID.MatchString(endpoint.id) {
				return false
			}
			if prev, ok := nodes[endpoint.id]; ok && prev.Distance(endpoint.pt) > .00001 {
				return false
			}
			nodes[endpoint.id] = endpoint.pt
		}
		walls[w.ID] = w
	}
	for n, o := range p.Openings {
		w, ok := walls[o.Wall]
		if !unique(o.ID) || !ok || o.Width <= 0 || o.Height <= 0 || o.Sill < 0 || o.Sill+o.Height > w.Height+.000001 || o.At < o.Width/2-.000001 || o.At+o.Width/2 > w.A.Distance(w.B)+.000001 {
			return false
		}
		if o.Swing != nil && math.Abs(*o.Swing) > 180 {
			return false
		}
		switch o.Kind {
		case "Door", "Double", "Sliding", "Window", "Glazing", "Passage":
		default:
			return false
		}
		for _, b := range p.Openings[:n] {
			if b.Wall == o.Wall && math.Abs(b.At-o.At) < (o.Width+b.Width)/2-.000001 {
				return false
			}
		}
	}
	for _, i := range p.Items {
		if len(i.Variant) > 32 || i.Group != "" && !ValidID.MatchString(i.Group) || !i.Coating.valid() || !unique(i.ID) || !valid(i.Point) || i.Width <= 0 || i.Depth <= 0 || i.Height <= 0 || math.Max(i.Width, math.Max(i.Height, i.Depth)) > 100 || !color.MatchString(i.Color) || strings.ContainsAny(i.Kind, " \t\n") || !strings.Contains(" "+Catalog+" ", " "+i.Kind+" ") {
			return false
		}
	}
	for _, f := range p.Rooms {
		if !f.FloorFinish.valid() || !f.CeilingFinish.valid() || (f.Surface != "" && f.Surface != "wood" && f.Surface != "tile" && f.Surface != "smooth") || !color.MatchString(f.Floor) || !color.MatchString(f.Ceiling) || len(f.Name) > 256 {
			return false
		}
	}
	return true
}

const JPEG = "data:image/jpeg;base64,"

func Preview(src string) []byte {
	if !strings.HasPrefix(src, JPEG) || len(src) > 5<<20 {
		return nil
	}
	b, e := base64.StdEncoding.DecodeString(strings.TrimPrefix(src, JPEG))
	if e != nil {
		return nil
	}
	cfg, e := jpeg.DecodeConfig(bytes.NewReader(b))
	if e != nil || cfg.Width > 2400 || cfg.Height > 2400 {
		return nil
	}
	return b
}

// A paid draft needs at least one usable floor. Trace endpoint cycles and
// reject disconnected segments, duplicate lines and zero-area outlines.
func (p Plan) HasFloor() bool {
	edges := map[Point][]Point{}
	for _, w := range p.Walls {
		edges[w.A] = append(edges[w.A], w.B)
		edges[w.B] = append(edges[w.B], w.A)
	}
	visited := map[Point]bool{}
	sums := map[Point]float64{}
	var visit func(Point, float64) bool
	visit = func(a Point, area float64) bool {
		if visited[a] {
			return math.Abs(sums[a]-area) >= 1
		}
		visited[a] = true
		sums[a] = area
		for _, b := range edges[a] {
			if visit(b, area+(a.X*b.Y-b.X*a.Y)/2) {
				return true
			}
		}
		return false
	}
	for a := range edges {
		if !visited[a] && visit(a, 0) {
			return true
		}
	}
	return false
}

type Diagnostic struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Point
	Target *Point `json:"target,omitempty"`
}
