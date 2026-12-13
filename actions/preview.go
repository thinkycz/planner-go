package actions

import (
	"app/models"
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"sort"
)

type point = models.Point

// Walk directed edges in angular order. Only bounded faces have positive signed area.
func Faces(p *models.Plan) (int, float64) {
	adj := map[point][]point{}
	for _, w := range p.Walls {
		adj[w.A] = append(adj[w.A], w.B)
		adj[w.B] = append(adj[w.B], w.A)
	}
	for a, list := range adj {
		sort.Slice(list, func(i, j int) bool {
			return math.Atan2(list[i].Y-a.Y, list[i].X-a.X) < math.Atan2(list[j].Y-a.Y, list[j].X-a.X)
		})
	}
	seen := map[[2]point]bool{}
	count, area := 0, 0.
	for start, list := range adj {
		for _, next := range list {
			a, b := start, next
			sum := 0.
			for !seen[[2]point{a, b}] {
				seen[[2]point{a, b}] = true
				sum += (a.X*b.Y - b.X*a.Y) / 2
				edges := adj[b]
				for i, v := range edges {
					if v == a {
						a, b = b, edges[(i+len(edges)-1)%len(edges)]
						break
					}
				}
			}
			if sum > .05 {
				count++
				area += sum
			}
		}
	}
	return count, area
}
func Preview(p *models.Plan) ([4][]byte, int, float64) {
	count, area := Faces(p)
	var layers [4][]byte
	s := 1600 / math.Max(p.Reference.Width, p.Reference.Height)
	bounds := image.Rect(0, 0, max(1, int(math.Round(s*p.Reference.Width))), max(1, int(math.Round(s*p.Reference.Height))))
	img := image.NewRGBA(bounds)
	save := func(n int) {
		var b bytes.Buffer
		_ = png.Encode(&b, img)
		layers[n] = b.Bytes()
		img = image.NewRGBA(bounds)
	}
	stroke := func(a, b point, width float64, c color.RGBA) {
		dx, dy := (b.X-a.X)*s, (b.Y-a.Y)*s
		length := math.Hypot(dx, dy)
		if length == 0 {
			return
		}
		x, y := a.X*s, a.Y*s
		rad := min(50., max(2., width*s/2))
		for i := 0.; i <= length; i += .6 {
			u, v := x+i*dx/length, y+i*dy/length
			if u < -rad || v < -rad || u > 1600+rad || v > 1600+rad {
				continue
			}
			for j := -rad; j <= rad; j += .6 {
				img.SetRGBA(int(u+j*dy/length), int(v-j*dx/length), c)
			}
		}
	}
	walls := map[string]models.Wall{}
	for _, w := range p.Walls {
		walls[w.ID] = w
		stroke(w.A, w.B, w.Width, color.RGBA{17, 98, 86, 255})
	}
	save(0)
	for _, o := range p.Openings {
		w := walls[o.Wall]
		at := func(d float64) point {
			f := d / w.A.Distance(w.B)
			return point{X: w.A.X + (w.B.X-w.A.X)*f, Y: w.A.Y + (w.B.Y-w.A.Y)*f}
		}
		c := color.RGBA{33, 145, 246, 255}
		if o.Kind == "Window" || o.Kind == "Glazing" {
			c = color.RGBA{62, 209, 221, 255}
		}
		stroke(at(o.At-o.Width/2), at(o.At+o.Width/2), w.Width+.04, c)
	}
	save(1)
	for _, v := range p.Items {
		sn, cs := math.Sincos(v.Angle * math.Pi / 180)
		if v.Width*s > 4000 || v.Depth*s > 4000 {
			continue
		}
		at := func(x, y float64) point { return point{X: v.X + x*cs - y*sn, Y: v.Y + x*sn + y*cs} }
		a, b := v.Width/2, v.Depth/2
		corners := []point{at(-a, -b), at(a, -b), at(a, b), at(-a, b)}
		for j, c := range corners {
			stroke(c, corners[(j+1)%4], .035, color.RGBA{115, 80, 169, 255})
		}
	}
	save(2)
	for _, d := range p.Diagnostics {
		for j := -10; j <= 10; j++ {
			for k := -10; k <= 10; k++ {
				if j*j+k*k <= 100 {
					img.SetRGBA(int(d.X*s)+j, int(d.Y*s)+k, color.RGBA{235, 104, 28, 255})
				}
			}
		}
	}
	save(3)
	return layers, count, area
}
