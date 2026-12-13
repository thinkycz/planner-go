package feature_test

import (
	"app/actions"
	"app/database/factories"
	"app/handlers/generations"
	"app/handlers/projects"
	"app/jobs"
	"app/models"
	"app/services"
	"app/tests"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"github.com/stripe/stripe-go/v82/webhook"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/queuetest"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"
)

func crop(t *testing.T) string {
	var b bytes.Buffer
	if e := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, 20, 20)), nil); e != nil {
		t.Fatal(e)
	}
	return models.JPEG + base64.StdEncoding.EncodeToString(b.Bytes())
}
func TestPrivatePlans(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk())
	u, v := c.Create(factories.User), c.Create(factories.User)
	owner, other := c.ActingAs(&u), c.NewBrowser().ActingAs(&v)
	const url = "/projects/flat"
	p := models.Plan{Version: 1, Name: "flat", Units: "m", Height: 3, Rooms: map[string]models.Finish{}, Walls: []models.Wall{}, Openings: []models.Opening{}, Items: []models.Item{}, Reference: &models.Reference{Src: crop(t), Width: 10, Height: 10}}
	f := projects.Input{Plan: p}
	owner.PutJSON(url, f).AssertOK().AssertJSONPath("revision", 1)
	owner.GetJSON(url).AssertOK().AssertJSONPath("src", p.Reference.Src)
	owner.PutJSON(url, f).AssertStatus(409)
	f.Revision = 1
	other.PutJSON(url, f).AssertStatus(409)
	other.GetJSON(url).AssertStatus(404)
	other.PostJSON(url+"/share", nil).AssertStatus(404)
	other.DeleteJSON(url).AssertStatus(404)
	owner.PutJSON(url, f).AssertOK().AssertJSONPath("revision", 2)
	f.Plan.Height = -1
	owner.PutJSON(url, f).AssertStatus(422)
	token := owner.PostJSON(url+"/share", nil).AssertOK().JSON[struct {
		Token string `json:"token"`
	}]()
	path := "/view/" + token.Token
	c.NewBrowser().Get(path).AssertOK().AssertDontSee("base64").AssertInertia("Dashboard")
	owner.DeleteJSON(url + "/share").AssertOK()
	c.NewBrowser().Get(path).AssertStatus(404)
	owner.DeleteJSON(url).AssertOK()
}
func TestCreditLifecycle(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk(), laraveltest.Env(map[string]string{"AI_ENABLED": "true", "BILLING_ENABLED": "true", "OPENAI_API_KEY": "fake"}))
	queuetest.New(c)
	u := c.Create(factories.User)
	owner := c.ActingAs(&u)
	ctx := c.Context()
	if _, e := db.Exec(ctx, "insert into purchases(id,user_id,quantity) values('cs_test',?,1)", u.ID); e != nil {
		t.Fatal(e)
	}
	cfg := services.From(ctx)
	cfg.Webhook = "whsec_example"
	raw := json.RawMessage(`{"id":"evt_test","object":"event","type":"checkout.session.completed","data":{"object":{"id":"cs_test","mode":"payment","payment_status":"paid"}}}`)
	signed := webhook.GenerateTestSignedPayload(&webhook.UnsignedPayload{Payload: raw, Secret: cfg.Webhook})
	c.PostJSON("/api/stripe", raw).AssertStatus(400)
	for range 2 {
		c.WithHeader("Stripe-Signature", signed.Header).PostJSON("/api/stripe", raw).AssertOK()
	}
	owner.GetJSON("/credits").AssertOK().AssertJSONPath("balance", 1)
	f := generations.Input{ID: "first", Src: crop(t), Purpose: "flat"}
	owner.PostJSON("/generations", f).AssertStatus(422)
	f.Consent = true
	for range 2 {
		owner.PostJSON("/generations", f).AssertOK()
	}
	owner.GetJSON("/credits").AssertOK().AssertJSONPath("balance", 0)
	f.ID = "another"
	owner.PostJSON("/generations", f).AssertStatus(402)
	for range 2 {
		if e := actions.Finish(ctx, "first", nil); e != nil {
			t.Fatal(e)
		}
	}
	owner.GetJSON("/credits").AssertOK().AssertJSONPath("balance", 1)
	owner.GetJSON("/generations/first").AssertOK().AssertJSONPath("status", "failed")

	draft := `{"width":10,"walls":[{"x1":1,"y1":1,"x2":8,"y2":1,"thickness":0.2},{"x1":8,"y1":1,"x2":8,"y2":8,"thickness":0.2},{"x1":8,"y1":8,"x2":1,"y2":1,"thickness":0.2}],"items":[],"openings":[]}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fake" {
			t.Error("missing provider credential")
		}
		if err := json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": draft}}}}); err != nil {
			t.Error(err)
		}
	}))
	defer server.Close()
	cfg.RecognitionURL = server.URL
	owner.PostJSON("/generations", f).AssertOK()
	for range 2 {
		if e := (jobs.Generate{ID: f.ID}).Handle(ctx); e != nil {
			t.Fatal(e)
		}
	}
	owner.GetJSON("/generations/another").AssertOK().AssertJSONPath("status", "ready")
	owner.GetJSON("/generations").AssertOK().AssertJSONCount("", 2)
	owner.GetJSON("/projects").AssertOK().AssertJSONCount("", 0)
	owner.Get("/generations/another/preview/walls").AssertOK()
	for range 2 {
		owner.PostJSON("/generations/another/accept", map[string]string{}).AssertOK()
	}
	owner.Get("/generations/another/preview/walls").AssertStatus(404)
	owner.GetJSON("/credits").AssertOK().AssertJSONPath("balance", 0)
	owner.GetJSON("/projects/another").AssertOK().AssertJSONPath("src", f.Src)
	owner.GetJSON("/projects").AssertOK().AssertJSONCount("", 1)
}

func TestGalleryV2(t *testing.T) {
	c := tests.New(t)
	u, v := c.Create(factories.User), c.Create(factories.User)
	owner, other := c.ActingAs(&u), c.NewBrowser().ActingAs(&v)
	plan := models.Plan{Version: 1, Name: "Gallery", Height: 3, Units: "m", Walls: []models.Wall{}, Openings: []models.Opening{}, Items: []models.Item{}, Rooms: map[string]models.Finish{}}
	const path = "/projects/room"
	owner.PutJSON(path, projects.Input{Plan: plan}).AssertOK()
	plan.Version = 2
	plan.Unit = "cm"
	plan.Walls = []models.Wall{{ID: "wall", Start: "a", End: "b", A: models.Point{}, B: models.Point{X: 4.15}, Width: .15, Height: 3, Color: "#aaaaaa", Right: &models.Coating{Material: "Brick"}}}
	area := 20.
	owner.PutJSON(path, projects.Input{Plan: plan, Revision: 1, Area: &area, Thumbnail: crop(t)}).AssertOK()
	owner.Get("/editor/room").AssertOK().AssertInertia("Dashboard").AssertProp("projectID", "room")
	other.Get("/editor/room").AssertStatus(404)
	other.PutJSON(path+"/favorite", map[string]bool{"favorite": true}).AssertStatus(404)
	owner.PutJSON(path+"/favorite", map[string]bool{"favorite": true}).AssertOK()
	owner.GetJSON("/projects?offset=0").AssertOK().AssertJSONPath("0.name", "Gallery").AssertJSONPath("0.favorite", true).AssertJSONPath("0.area", 20).AssertJSONMissingPath("0.document")
	c.AssertDatabaseHas("revisions", db.Values{"project_id": "room", "revision": 1})
	plan.Walls[0].End = "a"
	owner.PutJSON(path, projects.Input{Plan: plan, Revision: 2}).AssertStatus(422)
}

func TestVersionHistory(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk())
	u, v := c.Create(factories.User), c.Create(factories.User)
	owner, other := c.ActingAs(&u), c.NewBrowser().ActingAs(&v)
	const url = "/projects/history"
	f := projects.Input{RequestID: "first", SessionID: "work", Plan: models.Plan{Version: 2, Name: "before", Units: "m", Height: 3, Rooms: map[string]models.Finish{}, Walls: []models.Wall{}, Openings: []models.Opening{}, Items: []models.Item{}, Reference: &models.Reference{Src: crop(t), Width: 10, Height: 10}}}
	for range 2 {
		owner.PutJSON(url, f).AssertOK().AssertJSONPath("revision", 1)
	}
	cp := actions.VersionInput{Revision: 1, Label: "Kitchen", RequestID: "named"}
	other.PostJSON(url+"/checkpoints", cp).AssertStatus(404)
	for range 2 {
		owner.PostJSON(url+"/checkpoints", cp).AssertOK().AssertJSONPath("revision", 2)
	}
	f.Plan.Name = "after"
	f.Revision = 2
	f.RequestID = "second"
	for range 2 {
		owner.PutJSON(url, f).AssertOK().AssertJSONPath("revision", 3)
	}
	other.GetJSON(url + "/revisions").AssertStatus(404)
	other.GetJSON(url + "/revisions/2").AssertStatus(404)
	owner.GetJSON(url + "/revisions/2").AssertOK().AssertSee("before").AssertDontSee("base64")
	restore := actions.VersionInput{Revision: 2, From: 1, RequestID: "restore"}
	owner.PostJSON(url+"/restorations", restore).AssertStatus(409)
	restore.Revision = 3
	other.PostJSON(url+"/restorations", restore).AssertStatus(404)
	for range 2 {
		owner.PostJSON(url+"/restorations", restore).AssertOK().AssertJSONPath("revision", 4)
	}
	owner.GetJSON(url+"/revisions").AssertOK().AssertJSONPath("0.restoredFrom", 1).AssertJSONPath("2.label", "Kitchen")
	owner.GetJSON(url+"/revisions?before=3").AssertOK().AssertJSONPath("0.revision", 2)
	owner.GetJSON(url + "/revisions/3").AssertOK().AssertSee("after")
	owner.GetJSON(url).AssertOK().AssertSee("before").AssertJSONPath("src", f.Plan.Reference.Src)
}

func TestReviewPrivacyAndValidation(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk())
	u := c.Create(factories.User)
	owner := c.ActingAs(&u)
	const url = "/projects/aisle"
	guide := models.ClearanceGuide{ID: "route", Name: "PRIVATE_AISLE", Width: 1.2, Points: []models.Point{{X: 1, Y: 1}, {X: 3, Y: 7}}, Visible: true}
	f := projects.Input{Plan: models.Plan{Version: 2, Name: "Public shop", Units: "m", Height: 3, Rooms: map[string]models.Finish{}, Walls: []models.Wall{}, Openings: []models.Opening{}, Items: []models.Item{}, ClearanceGuides: []models.ClearanceGuide{guide}, ReviewSettings: &models.ReviewSettings{Preset: "shop", DefaultWidth: 1.2, Dismissed: []string{"privatepair"}}}}
	owner.PutJSON(url, f).AssertOK()
	token := owner.PostJSON(url+"/share", nil).AssertOK().JSON[struct {
		Token string `json:"token"`
	}]()
	c.NewBrowser().Get("/view/" + token.Token).AssertOK().AssertSee("Public shop").AssertDontSee("PRIVATE_AISLE").AssertDontSee("clearanceGuides").AssertDontSee("reviewSettings").AssertDontSee("privatepair")
	f.Revision = 1
	f.Plan.ClearanceGuides = []models.ClearanceGuide{guide, guide}
	owner.PutJSON(url, f).AssertStatus(422)
	for _, change := range []func(*models.ClearanceGuide){
		func(g *models.ClearanceGuide) { g.Width = -1 },
		func(g *models.ClearanceGuide) { g.Points = []models.Point{{X: 0}} },
		func(g *models.ClearanceGuide) { g.Points = []models.Point{{X: 2100}, {X: 1}} },
		func(g *models.ClearanceGuide) { g.Points = make([]models.Point, 101) },
	} {
		g := guide
		change(&g)
		f.Plan.ClearanceGuides = []models.ClearanceGuide{g}
		owner.PutJSON(url, f).AssertStatus(422)
	}
	f.Plan.ClearanceGuides = nil
	f.Plan.ReviewSettings = nil
	owner.PutJSON(url, f).AssertOK()
	owner.GetJSON(url).AssertOK().AssertDontSee("PRIVATE_AISLE")
	owner.PostJSON(url+"/restorations", actions.VersionInput{Revision: 2, From: 1}).AssertOK()
	owner.GetJSON(url).AssertOK().AssertSee("PRIVATE_AISLE").AssertSee("privatepair")
}

func TestImportReviewIsolationExpiryAndLimit(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk(), laraveltest.Env(map[string]string{"AI_ENABLED": "true", "BILLING_ENABLED": "true", "OPENAI_API_KEY": "fake"}))
	queuetest.New(c)
	u, v := c.Create(factories.User), c.Create(factories.User)
	owner, other := c.ActingAs(&u), c.NewBrowser().ActingAs(&v)
	ctx := c.Context()
	run := func(query string, args ...any) {
		t.Helper()
		if _, e := db.Exec(ctx, query, args...); e != nil {
			t.Fatal(e)
		}
	}
	run("insert into credits(user_id,amount,reason,event) values(?,1,'purchase','test')", u.ID)
	f := generations.Input{ID: "first", Src: crop(t), Purpose: "test", Consent: true, Furnish: true}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct{ Content json.RawMessage }
		}
		if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
			t.Error(e)
		}
		if bytes.Contains(body.Messages[0].Content, []byte("Suggest furniture")) {
			w.WriteHeader(503)
			return
		}
		draft := `{"width":10,"walls":[{"x1":1,"y1":1,"x2":8,"y2":1,"thickness":0.2,"uncertain":true},{"x1":8,"y1":1,"x2":8,"y2":8,"thickness":0.2},{"x1":8,"y1":8,"x2":1,"y2":1,"thickness":0.2}],"openings":[]}`
		if e := json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": draft}}}}); e != nil {
			t.Error(e)
		}
	}))
	defer server.Close()
	services.From(ctx).RecognitionURL = server.URL
	ready := func() {
		t.Helper()
		owner.PostJSON("/generations", f).AssertOK()
		if e := (jobs.Generate{ID: f.ID}).Handle(ctx); e != nil {
			t.Fatal(e)
		}
		owner.GetJSON("/credits").AssertJSONPath("reserved", 1).AssertJSONPath("balance", 0)
		owner.GetJSON("/generations/"+f.ID).AssertOK().AssertJSONPath("status", "ready").AssertJSONPath("issues", 2).AssertDontSee("target").AssertDontSee("walls")
	}
	ready()
	for _, layer := range []string{"source", "furniture", "issues", "openings", "walls"} {
		url := "/generations/first/preview/" + layer
		other.Get(url).AssertStatus(404)
		res := owner.Get(url).AssertOK().AssertHeader("Cache-Control", "private, no-store")
		if layer == "source" {
			res.AssertHeader("Content-Type", "image/jpeg")
		} else {
			res.AssertHeader("Content-Type", "image/png")
			if _, e := png.Decode(bytes.NewBufferString(res.Body)); e != nil {
				t.Fatal(e)
			}
		}
	}
	other.PostJSON("/generations/first/accept", map[string]string{}).AssertStatus(404)
	other.PostJSON("/generations/first/reject", map[string]string{}).AssertStatus(404)
	for range 2 {
		owner.PostJSON("/generations/first/reject", map[string]string{}).AssertOK()
	}
	owner.PostJSON("/generations/first/accept", map[string]string{}).AssertStatus(409)
	owner.GetJSON("/credits").AssertJSONPath("balance", 1).AssertJSONPath("reserved", 0)
	f.ID = "second"
	ready()
	run("update generations set expires=now()-interval '1 second' where id='second'")
	owner.Get("/generations/second/preview/source").AssertStatus(404)
	owner.PostJSON("/generations/second/accept", map[string]string{}).AssertStatus(409)
	owner.GetJSON("/generations/second").AssertJSONPath("status", "expired")
	f.ID = "third"
	owner.PostJSON("/generations", f).AssertOK()
	run("update generations set created_at=now()-interval '31 minutes' where id='third'")
	for range 2 {
		if e := actions.ExpireGenerations(ctx); e != nil {
			t.Fatal(e)
		}
	}
	owner.GetJSON("/credits").AssertJSONPath("balance", 1).AssertJSONPath("reserved", 0)
	owner.PostJSON("/generations", f).AssertOK()
	f.ID = "fourth"
	owner.PostJSON("/generations", f).AssertStatus(429)
	run("update generations set created_at=now()-interval '25 hours' where id='first'")
	owner.PostJSON("/generations", f).AssertOK()
}
func TestConcurrentReviewDecision(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk(), laraveltest.Env(map[string]string{"AI_ENABLED": "true", "BILLING_ENABLED": "true", "OPENAI_API_KEY": "fake"}))
	queuetest.New(c)
	u := c.Create(factories.User)
	ctx := c.Context()
	owner := c.ActingAs(&u)
	if _, e := db.Exec(ctx, "insert into credits(user_id,amount,reason,event) values(?,1,'purchase','test')", u.ID); e != nil {
		t.Fatal(e)
	}
	f := generations.Input{ID: "race", Src: crop(t), Purpose: "test", Consent: true}
	owner.PostJSON("/generations", f).AssertOK()
	var rec jobs.Recognition
	if e := json.Unmarshal([]byte(`{"width":10,"walls":[{"x1":1,"y1":1,"x2":8,"y2":1,"thickness":0.2},{"x1":8,"y1":1,"x2":8,"y2":8,"thickness":0.2},{"x1":8,"y1":8,"x2":1,"y2":1,"thickness":0.2}]}`), &rec); e != nil {
		t.Fatal(e)
	}
	p := rec.Plan(actions.Generation{Purpose: f.Purpose}, 1)
	if e := actions.Finish(ctx, f.ID, p); e != nil {
		t.Fatal(e)
	}
	start := make(chan struct{})
	results := make(chan error, 2)
	for _, choice := range []string{"accepted", "rejected"} {
		go func() { <-start; results <- actions.Resolve(db.Concurrent(ctx), f.ID, u.ID, choice, "") }()
	}
	close(start)
	a, b := <-results, <-results
	if !(a == nil && b == actions.Conflict || b == nil && a == actions.Conflict) {
		t.Fatalf("expected one winner, got %v, %v", a, b)
	}
	state, e := db.SelectOne[struct{ Projects, Balance, Drafts, Events int }](ctx, "select (select count(*) from projects where id='race') as projects,(select coalesce(sum(amount),0) from credits where user_id=?) as balance,(select count(*) from import_drafts where id='race') as drafts,(select count(*) from credits where event in ('refund:race','accept:race')) as events", u.ID)
	if e != nil || state.Projects+state.Balance != 1 || state.Drafts != 0 || state.Events != 1 {
		t.Fatalf("%+v %v", state, e)
	}
}
