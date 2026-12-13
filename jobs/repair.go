package jobs

import (
	"app/models"
	"fmt"
	"math"
	"sort"
)

type pt = models.Point

func at(a, b pt, t float64) pt { return pt{X: a.X + (b.X-a.X)*t, Y: a.Y + (b.Y-a.Y)*t} }
func project(a, b, v pt) float64 {
	x, y := b.X-a.X, b.Y-a.Y
	return ((v.X-a.X)*x + (v.Y-a.Y)*y) / (x*x + y*y)
}
func note(p *models.Plan, id, kind string, a pt, target *pt) {
	if len(p.Diagnostics) < 2000 {
		p.Diagnostics = append(p.Diagnostics, models.Diagnostic{ID: id, Kind: kind, Point: a, Target: target})
	}
}
func repair(p *models.Plan) bool {
	cuts := make([][]pt, len(p.Walls))
	for i, w := range p.Walls {
		if w.A.Distance(w.B) < .01 {
			return false
		}
		cuts[i] = []pt{w.A, w.B}
		for j, v := range p.Walls {
			if i == j {
				continue
			}
			for _, q := range []pt{v.A, v.B} {
				t := project(w.A, w.B, q)
				if t > 0 && t < 1 && at(w.A, w.B, t).Distance(q) < .001 {
					cuts[i] = append(cuts[i], q)
				}
			}
			if j > i {
				continue
			}
			dx, dy := w.B.X-w.A.X, w.B.Y-w.A.Y
			x, y := v.B.X-v.A.X, v.B.Y-v.A.Y
			det := dx*y - dy*x
			if math.Abs(det) < 1e-8 {
				continue
			}
			t := ((v.A.X-w.A.X)*y - (v.A.Y-w.A.Y)*x) / det
			q := at(w.A, w.B, t)
			u := project(v.A, v.B, q)
			if t > 0 && t < 1 && u > 0 && u < 1 && min(q.Distance(w.A), q.Distance(w.B), q.Distance(v.A), q.Distance(v.B)) >= .01 {
				cuts[i] = append(cuts[i], q)
				cuts[j] = append(cuts[j], q)
			}
		}
	}
	old, ops := p.Walls, p.Openings
	p.Walls = []models.Wall{}
	p.Openings = []models.Opening{}
	seen := map[[2]pt]models.Wall{}
	degree := map[pt]int{}
	for i, raw := range old {
		points := cuts[i]
		sort.Slice(points, func(i, j int) bool { return raw.A.Distance(points[i]) < raw.A.Distance(points[j]) })
		a := raw.A
		for _, b := range points[1:] {
			if a.Distance(b) < .01 {
				continue
			}
			w := raw
			w.A = a
			w.B = b
			if a != raw.A {
				w.ID = fmt.Sprintf("s%d", len(p.Walls))
				note(p, w.ID, "split", a, nil)
			}
			if prior, ok := seen[[2]pt{a, b}]; ok {
				w = prior
				note(p, w.ID, "duplicate", a, nil)
			} else {
				seen[[2]pt{a, b}] = w
				seen[[2]pt{b, a}] = w
				p.Walls = append(p.Walls, w)
				if len(p.Walls) > 500 {
					return false
				}
				degree[a]++
				degree[b]++
			}
			for _, o := range ops {
				if o.Wall != raw.ID {
					continue
				}
				d := o.At - raw.A.Distance(a)
				if d < 0 || d >= a.Distance(b) {
					continue
				}
				o.Wall = w.ID
				o.At = d
				if a != w.A {
					o.At = a.Distance(b) - d
				}
				if o.Width <= 0 || o.Width > a.Distance(b) {
					note(p, w.ID, "omitted", a, nil)
					continue
				}
				fixed := max(o.Width/2, min(o.At, a.Distance(b)-o.Width/2))
				if fixed != o.At {
					note(p, o.ID, "adjusted", a, nil)
					o.At = fixed
				}
				p.Openings = append(p.Openings, o)
			}
			a = b
		}
	}
	for _, w := range p.Walls {
		for _, a := range []pt{w.A, w.B} {
			if degree[a] != 1 {
				continue
			}
			var dest *pt
			best := .26
			for _, other := range p.Walls {
				if other.ID == w.ID {
					continue
				}
				q := at(other.A, other.B, max(0., min(1., project(other.A, other.B, a))))
				if d := q.Distance(a); d < best && d > .001 {
					best = d
					dest = &q
				}
			}
			note(p, w.ID, "loose", a, dest)
		}
	}
	return p.Valid() && p.HasFloor()
}
