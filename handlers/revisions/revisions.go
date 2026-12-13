package revisions

import (
	"app/models"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"strconv"
	"time"
)

type Summary struct {
	Revision     int        `json:"revision"`
	CreatedAt    *time.Time `json:"createdAt"`
	Kind         string     `json:"kind"`
	Label        string     `json:"label"`
	SessionID    string     `json:"sessionId"`
	RestoredFrom *int       `json:"restoredFrom"`
}

func Index(r *web.Request) *web.Response {
	input, e := r.Query[struct {
		Before int `json:"before"`
	}]()
	if e != nil {
		return web.Fail(e)
	}
	id, uid := r.PathValue("id"), models.CurrentUser(r).ID
	if _, e := db.SelectOne[struct{ ID string }](r, "select id from projects where id=? and user_id=?", id, uid); e != nil {
		return web.Fail(e)
	}
	rows, e := db.Select[Summary](r, "select v.revision,v.created_at,v.kind,v.label,v.session_id,v.restored_from from revisions v join projects p on p.id=v.project_id where p.id=? and p.user_id=? and (?=0 or v.revision<?) order by v.revision desc limit 40", id, uid, input.Before, input.Before)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(rows)
}
func Show(r *web.Request) *web.Response {
	rev, e := strconv.Atoi(r.PathValue("revision"))
	if e != nil || rev < 1 {
		return web.Abort(404)
	}
	row, e := db.SelectOne[struct {
		Document string `json:"document"`
	}](r, "select v.document from revisions v join projects p on p.id=v.project_id where p.id=? and p.user_id=? and v.revision=?", r.PathValue("id"), models.CurrentUser(r).ID, rev)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(row)
}
