package sets

import (
	"app/actions"
	"app/models"
	"context"
	"encoding/json"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"strings"
)

type Set struct {
	ID    string        `json:"id"`
	Name  string        `json:"name"`
	Items []models.Item `json:"items"`
}

func Usage(r *web.Request) *web.Response {
	u, e := actions.StorageUsage(r, models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(u)
}
func Index(r *web.Request) *web.Response {
	rows, e := db.Select[struct{ ID, Name, Items string }](r, "select id,name,items from furniture_sets where user_id=? order by name,id", models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	sets := []Set{}
	for _, row := range rows {
		s := Set{ID: row.ID, Name: row.Name}
		if e = json.Unmarshal([]byte(row.Items), &s.Items); e != nil {
			return web.Fail(e)
		}
		sets = append(sets, s)
	}
	return web.JSON(sets)
}
func Update(r *web.Request) *web.Response {
	s, e := r.JSON[Set]()
	if e != nil {
		return web.Fail(e)
	}
	s.Name = strings.TrimSpace(s.Name)
	s.ID = r.PathValue("id")
	p := models.Plan{Units: "m", Height: 3, Version: 2, Items: s.Items, Walls: []models.Wall{}, Openings: []models.Opening{}, Rooms: map[string]models.Finish{}}
	if !models.ValidID.MatchString(s.ID) || s.Name == "" || len([]rune(s.Name)) > 80 || len(s.Items) == 0 || len(s.Items) > 100 || !p.Valid() {
		return web.Abort(422)
	}
	items, e := json.Marshal(s.Items)
	if e != nil {
		return web.Fail(e)
	}
	uid := models.CurrentUser(r).ID
	e = db.Transaction(r, func(ctx context.Context) error {
		if e := actions.LockOwner(ctx, uid); e != nil {
			return e
		}
		_, e := db.Exec(ctx, "insert into furniture_sets(user_id,id,name,items) values(?,?,?,?) on conflict(user_id,id) do update set name=excluded.name,items=excluded.items", uid, s.ID, s.Name, string(items))
		if e != nil {
			return e
		}
		return actions.CheckUsage(ctx, uid)
	})
	if e == actions.ErrQuota {
		return web.Abort(413)
	}
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(s)
}
func Destroy(r *web.Request) *web.Response {
	_, e := db.Exec(r, "delete from furniture_sets where user_id=? and id=?", models.CurrentUser(r).ID, r.PathValue("id"))
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(true)
}
