package jobs

import (
	"app/actions"
	"encoding/json"
	"testing"
)

func TestDraft(t *testing.T) {
	var rec Recognition
	if e := json.Unmarshal([]byte(`{"width":10,"walls":[{"x1":1,"y1":1,"x2":8,"y2":1,"thickness":0.2},{"x1":8.02,"y1":1,"x2":8,"y2":8,"thickness":0.2},{"x1":8,"y1":8,"x2":1,"y2":1,"thickness":0.2}],"openings":[{"kind":"Door","at":3,"width":1,"wall":0}],"items":[{"kind":"Chair","x":4,"y":2,"width":0.5,"depth":0.5,"height":1,"suggested":true}]}`), &rec); e != nil {
		t.Fatal(e)
	}
	g := actions.Generation{Purpose: "shop"}
	p := rec.Plan(g, 1)
	if p == nil || !p.Valid() || !p.Estimated || !p.HasFloor() || len(p.Items) != 0 {
		t.Fatal("expected repaired, unfurnished floor")
	}
	g.Furnish = true
	p = rec.Plan(g, 1)
	if len(p.Items) != 1 || !p.Items[0].Suggested {
		t.Fatal("missing suggestions")
	}
	p.Walls[2].B.Y = 3
	if p.HasFloor() {
		t.Fatal("open lines should not be billable")
	}
	p.Openings[0].Width = 15
	if p.Valid() {
		t.Fatal("oversized door")
	}
	if rec.Plan(g, .2) != nil {
		t.Fatal("outside crop")
	}
}
func TestSplitPartition(t *testing.T) {
	var rec Recognition
	if e := json.Unmarshal([]byte(`{"width":10,"walls":[{"x1":1,"y1":1,"x2":9,"y2":1,"thickness":0.2},{"x1":9,"y1":1,"x2":9,"y2":9,"thickness":0.2},{"x1":9,"y1":9,"x2":1,"y2":9,"thickness":0.2},{"x1":1,"y1":9,"x2":1,"y2":1,"thickness":0.2},{"x1":5,"y1":1,"x2":5,"y2":9,"thickness":0.15},{"x1":1,"y1":9,"x2":1,"y2":1,"thickness":0.2}],"openings":[{"kind":"Door","at":6,"width":1,"wall":0}]}`), &rec); e != nil {
		t.Fatal(e)
	}
	p := rec.Plan(actions.Generation{Purpose: "shop"}, 1)
	if p == nil || len(p.Walls) != 7 || len(p.Openings) != 1 || p.Openings[0].At != 2 {
		t.Fatalf("bad repair %+v", p)
	}
	if count, area := actions.Faces(p); count != 2 || area != 64 {
		t.Fatalf("%d rooms, %f area", count, area)
	}
}
