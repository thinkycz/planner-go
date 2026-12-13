package feature_test

import (
	"app/actions"
	"app/database/factories"
	"app/handlers/projects"
	"app/handlers/sets"
	"app/jobs"
	"app/models"
	"app/services"
	"app/tests"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"testing"
)

func TestFreeOnly(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk())
	u := c.Create(factories.User)
	owner := c.ActingAs(&u)
	owner.GetJSON("/credits").AssertStatus(404)
	owner.PostJSON("/purchases", nil).AssertStatus(404)
	owner.PostJSON("/generations", nil).AssertStatus(404)
	owner.GetJSON("/generations").AssertStatus(404)
	c.PostJSON("/api/stripe", nil).AssertStatus(404)
	ctx := c.Context()
	_, err := db.Exec(ctx, `insert into generations(id,user_id,source,purpose,furnish,status) values('wait',?,'test.jpg','house',false,'pending'),('review',?,'ready.jpg','shop',false,'ready')`, u.ID, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	if e := (jobs.Generate{ID: "wait"}).Handle(ctx); e != nil {
		t.Fatal(e)
	}
	for range 2 {
		if e := actions.ExpireGenerations(ctx); e != nil {
			t.Fatal(e)
		}
	}
	row, e := db.SelectOne[struct{ Total int }](ctx, "select coalesce(sum(amount),0) total from credits where user_id=?", u.ID)
	if e != nil || row.Total != 2 {
		t.Fatalf("expected two releases, got %+v %v", row, e)
	}
}
func TestCloudVerificationAndLimits(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk())
	u := c.Create(factories.User.State(factories.Unverified))
	guest := c.NewBrowser().ActingAs(&u)
	guest.Get("/editor").AssertOK()
	guest.GetJSON("/projects").AssertStatus(403)
	guest.PutJSON("/projects/flat", nil).AssertStatus(403)
	guest.PostJSON("/projects/flat/share", nil).AssertStatus(403)
	guest.GetJSON("/furniture-sets").AssertStatus(403)
	a, b := c.Create(factories.User), c.Create(factories.User)
	owner, other := c.ActingAs(&a), c.NewBrowser().ActingAs(&b)
	s := services.From(c.Context())
	s.MaxProjects = 1
	s.MaxSets = 1
	p := models.Plan{Units: "m", Height: 3, Version: 2, Items: []models.Item{}, Walls: []models.Wall{}, Openings: []models.Opening{}, Rooms: map[string]models.Finish{}, Views: []models.Viewpoint{{ID: "start", Name: "Entry"}}, TourStart: "start", TourMode: "Walk"}
	owner.PutJSON("/projects/flat", projects.Input{Plan: p}).AssertOK()
	owner.PutJSON("/projects/copy", projects.Input{Plan: p}).AssertStatus(413)
	owner.GetJSON("/projects/copy").AssertStatus(404)
	p.TourStart = "missing"
	owner.PutJSON("/projects/flat", projects.Input{Plan: p, Revision: 1}).AssertStatus(422)
	set := sets.Set{Name: "Desk", Items: []models.Item{{ID: "chair", Kind: "Chair", Width: 1, Height: 1, Depth: 1, Color: "#aaaaaa"}}}
	owner.PutJSON("/furniture-sets/work", set).AssertOK()
	other.GetJSON("/furniture-sets").AssertDontSee("Desk")
	other.DeleteJSON("/furniture-sets/work").AssertOK()
	owner.GetJSON("/furniture-sets").AssertJSONPath("0.name", "Desk")
	owner.PutJSON("/furniture-sets/second", set).AssertStatus(413)
	owner.GetJSON("/storage-usage").AssertJSONPath("sets", 1).AssertJSONPath("projects", 1)
	s.MaxBytes = 1
	p.TourStart = ""
	owner.PutJSON("/projects/flat", projects.Input{Plan: p, Revision: 1}).AssertStatus(413)
	owner.GetJSON("/projects/flat").AssertJSONPath("project.revision", 1)
	owner.DeleteJSON("/furniture-sets/work").AssertOK()
	owner.DeleteJSON("/projects/flat").AssertOK()
	owner.GetJSON("/storage-usage").AssertJSONPath("bytes", 0)
}
func TestDeletePlannerAccount(t *testing.T) {
	c := tests.New(t)
	u := c.Create(factories.User)
	owner := c.ActingAs(&u)
	owner.DeleteJSON("/account", map[string]string{"current_password": "wrong"}).AssertStatus(422)
	owner.Get("/settings").AssertOK()
	owner.DeleteJSON("/account", map[string]string{"current_password": "password"}).AssertRedirect("/login")
	c.NewBrowser().Get("/dashboard").AssertRedirect("/login")
	row, e := db.SelectOne[struct{ Total int }](c.Context(), "select count(*) total from users where id=?", u.ID)
	if e != nil || row.Total != 0 {
		t.Fatal("user still present", e)
	}
}

func TestGuestOnlyLaunch(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{"ACCOUNTS_ENABLED": "false"}))
	for _, path := range []string{"/", "/editor", "/help"} {
		c.Get(path).AssertStatus(200)
	}
	for _, path := range []string{"/login", "/register", "/forgot-password", "/projects", "/view/example", "/settings", "/dashboard"} {
		c.Get(path).AssertStatus(404)
	}
	c.PostJSON("/register", nil).AssertStatus(404)
}
