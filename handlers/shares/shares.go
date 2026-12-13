package shares

import (
	"app/models"
	"crypto/rand"
	"encoding/json"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
	row, err := db.SelectOne[struct{ Document string }](r, "select document from projects where share_token=?", r.PathValue("token"))
	if err != nil {
		return web.Fail(err)
	}
	var plan models.Plan
	if err = json.Unmarshal([]byte(row.Document), &plan); err != nil {
		return web.Fail(err)
	}
	plan.Reference = nil
	plan.ClearanceGuides = nil
	plan.ReviewSettings = nil
	plan.Diagnostics = nil
	public, err := json.Marshal(plan)
	if err != nil {
		return web.Fail(err)
	}
	return inertia.Render("Dashboard", inertia.Props{"shared": string(public)})
}
func Store(r *web.Request) *web.Response   { return set(r, rand.Text()) }
func Destroy(r *web.Request) *web.Response { return set(r, "") }
func set(r *web.Request, token string) *web.Response {
	result, e := db.Exec(r, "update projects set share_token=nullif(?,'') where id=? and user_id=?", token, r.PathValue("id"), models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	n, e := result.RowsAffected()
	if e != nil {
		return web.Fail(e)
	}
	if n == 0 {
		return web.Abort(404)
	}
	return web.JSON(map[string]string{"token": token})
}
