package favorites

import (
	"app/models"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

func Update(r *web.Request) *web.Response {
	f, e := r.JSON[struct {
		Favorite bool `json:"favorite"`
	}]()
	if e != nil {
		return web.Fail(e)
	}
	row, e := db.SelectOne[struct {
		Favorite bool `json:"favorite"`
	}](r, "update projects set favorite=? where id=? and user_id=? returning favorite", f.Favorite, r.PathValue("id"), models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(row)
}
