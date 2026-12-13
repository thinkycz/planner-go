package commands

import (
	"app/jobs"
	"app/services"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestPilot(t *testing.T) {
	b := Benchmark{group: "pilot", live: true, ceiling: 5, input: 2, output: 8, maximum: .4, report: "test"}
	cfg := &services.Services{Model: "gpt-4.1", OpenAI: "fake"}
	if e := b.validate(cfg); e != nil {
		t.Fatal(e)
	}
	b.ceiling = 5.01
	if b.validate(cfg) == nil {
		t.Fatal("over budget")
	}
	b.ceiling = 5
	b.group = "held-out"
	if b.validate(cfg) == nil {
		t.Fatal("paid held-out run")
	}
	for base := 0; base < 40; base += 10 {
		n, f := 0, 0
		for i := base; i < base+10; i++ {
			if pilot(i) {
				n++
				if i%2 == 0 {
					f++
				}
			}
		}
		if n != 2 || f != 1 {
			t.Fatal("unbalanced pilot")
		}
	}
}
func TestResumeAndCost(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state")
	cp := checkpoint{Report: run{Budget: .81, Maximum: .4, Input: 2, Output: 8}}
	var fatal error
	calls := 0
	send := func(u *jobs.Usage) (*jobs.Recognition, error) {
		calls++
		if calls == 1 {
			return nil, errors.New("timeout")
		}
		u.Input = 1000
		u.Output = 1000
		return &jobs.Recognition{Width: 5}, nil
	}
	if _, e := cp.runner(path, &fatal)("architecture", send); e != nil || calls != 2 || fatal != nil {
		t.Fatal(e, calls, fatal)
	}
	var resumed checkpoint
	data, e := os.ReadFile(path)
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(data, &resumed); e != nil {
		t.Fatal(e)
	}
	if r, e := resumed.runner(path, &fatal)("architecture", send); e != nil || r.Width != 5 || calls != 2 {
		t.Fatal("replayed successful request")
	}
	if _, e := resumed.runner(path, &fatal)("furniture", send); e != nil || calls != 3 {
		t.Fatal("missing furniture", e, resumed.Report.Spent)
	}
	if resumed.Report.Spent < .41999 || resumed.Report.Spent > .42001 {
		t.Fatal(resumed.Report.Spent)
	}
}
func TestInterruptionAndAllowance(t *testing.T) {
	var fatal error
	cp := checkpoint{Report: run{Budget: .5, Maximum: .4, Spent: .4}, Pending: []attempt{{Stage: "architecture", Status: "unknown"}}}
	send := func(*jobs.Usage) (*jobs.Recognition, error) { t.Fatal("unexpected dispatch"); return nil, nil }
	if _, e := cp.runner("", &fatal)("architecture", send); e == nil {
		t.Fatal("replayed ambiguous attempt")
	}
	if _, e := cp.runner("", &fatal)("furniture", send); !errors.Is(e, exhausted) {
		t.Fatal(e)
	}
}
