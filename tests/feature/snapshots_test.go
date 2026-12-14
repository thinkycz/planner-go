package feature_test

import (
	"app/models"
	"app/tests"
	"go.laravel.com/laraveltest"
	"strconv"
	"testing"
)

func TestGuestSnapshots(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{"ACCOUNTS_ENABLED": "false"}))
	const key = "135c7c78-5f27-49a4-87ab-9c3cfda2a9fa"
	p := models.Plan{Version: 2, Name: "Market", Units: "m", Height: 3, Rooms: map[string]models.Finish{}, Walls: []models.Wall{}, Openings: []models.Opening{}, Items: []models.Item{}, Reference: &models.Reference{Src: crop(t), Width: 10, Height: 10}, Views: []models.Viewpoint{{ID: "entry", Name: "Entrance"}}, TourStart: "entry", ClearanceGuides: []models.ClearanceGuide{{Name: "Private route"}}, ReviewSettings: &models.ReviewSettings{Preset: "shop"}}
	for i := range 100 {
		p.Items = append(p.Items, models.Item{ID: "chair" + strconv.Itoa(i), Kind: "Chair", Width: .5, Depth: .5, Height: 1, Color: "#b48258"})
	}
	publish := func() string {
		return c.PostJSON("/snapshots", map[string]any{"key": key, "plan": p}).AssertOK().JSON[struct {
			Token string `json:"token"`
		}]().Token
	}
	token := publish()
	guest := c.NewBrowser()
	url := "/s/" + token
	guest.Get(url).AssertOK().AssertSee("Market").AssertSee("Entrance").AssertDontSee(key).AssertDontSee("base64").AssertDontSee("reviewSettings").AssertDontSee("Private route").AssertInertia("Dashboard")
	guest.DeleteJSON("/snapshots/"+token, map[string]string{"key": token}).AssertStatus(404)
	p.Name = "New layout"
	if publish() != token {
		t.Fatal("updated snapshot changed link")
	}
	guest.Get(url).AssertOK().AssertSee("New layout")
	p.Height = -1
	c.PostJSON("/snapshots", map[string]any{"key": key, "plan": p}).AssertStatus(422)
	c.DeleteJSON("/snapshots/"+token, map[string]string{"key": key}).AssertOK()
	guest.Get(url).AssertStatus(404)
}
