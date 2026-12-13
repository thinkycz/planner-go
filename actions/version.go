package actions

import (
	"app/models"
	"context"
	"encoding/json"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"strings"
)

func ValidWrite(request, session string) bool {
	return (request == "" || models.ValidID.MatchString(request)) && (session == "" || models.ValidID.MatchString(session))
}
func Replay(r *web.Request, request string, base int, kind string) *web.Response {
	if request != "" {
		rows, e := db.Select[struct{ Revision int }](r, "select v.revision from revisions v join projects p on p.id=v.project_id where p.id=? and p.user_id=? and v.request_id=? and v.revision=? and v.kind=?", r.PathValue("id"), models.CurrentUser(r).ID, request, base+1, kind)
		if e != nil {
			return web.Fail(e)
		}
		if len(rows) > 0 {
			return web.JSON(map[string]int{"revision": base + 1})
		}
	}
	return web.Abort(409)
}

type VersionInput struct {
	Revision  int     `json:"revision"`
	From      int     `json:"from"`
	Label     string  `json:"label"`
	RequestID string  `json:"requestId"`
	SessionID string  `json:"sessionId"`
	Thumbnail string  `json:"thumbnail"`
	Area      float64 `json:"area"`
}

func Version(r *web.Request, kind string) *web.Response {
	v, e := r.JSON[VersionInput]()
	if e != nil {
		return web.Fail(e)
	}
	v.Label = strings.TrimSpace(v.Label)
	if !ValidWrite(v.RequestID, v.SessionID) || v.Revision < 1 {
		return web.Abort(422)
	}
	if kind == "checkpoint" {
		if v.Label == "" || len([]rune(v.Label)) > 80 {
			return web.Abort(422)
		}
		v.From = v.Revision
	} else {
		v.Label = ""
		if v.From < 1 || v.From > v.Revision || v.Area < 0 || v.Area > 16000000 || v.Thumbnail != "" && (len(v.Thumbnail) > 96000 || models.Preview(v.Thumbnail) == nil) {
			return web.Abort(422)
		}
	}
	id, uid := r.PathValue("id"), models.CurrentUser(r).ID
	saved, invalid := false, false
	e = db.Transaction(r, func(ctx context.Context) error {
		if e := LockOwner(ctx, uid); e != nil {
			return e
		}
		row, e := db.SelectOne[struct {
			Document string
			Revision int
		}](ctx, "select v.document,p.revision from projects p join revisions v on p.id=v.project_id where p.id=? and p.user_id=? and v.revision=? for update of p", id, uid, v.From)
		if e != nil || row.Revision != v.Revision {
			return e
		}
		var plan models.Plan
		if json.Unmarshal([]byte(row.Document), &plan) != nil || !plan.Valid() {
			invalid = true
			return nil
		}
		var from any
		if kind == "restore" {
			from = v.From
		}
		res, e := db.Exec(ctx, "insert into revisions(project_id,revision,document,label,kind,restored_from,request_id,session_id) values(?,?,?,?,?,?,nullif(?,''),?) on conflict do nothing", id, v.Revision+1, row.Document, v.Label, kind, from, v.RequestID, v.SessionID)
		if e != nil {
			return e
		}
		n, e := res.RowsAffected()
		if e != nil || n == 0 {
			return e
		}
		_, e = db.Exec(ctx, "update projects set revision=revision+1,updated_at=now(),document=? where id=? and user_id=?", row.Document, id, uid)
		if e == nil && kind == "restore" {
			_, e = db.Exec(ctx, "update projects set thumbnail=?,area=? where id=?", v.Thumbnail, v.Area, id)
		}
		saved = e == nil
		if e != nil {
			return e
		}
		return CheckUsage(ctx, uid)
	})
	if e == ErrQuota {
		return web.Abort(413)
	}
	if e != nil {
		return web.Fail(e)
	}
	if invalid {
		return web.Abort(422)
	}
	if !saved {
		return Replay(r, v.RequestID, v.Revision, kind)
	}
	return web.JSON(map[string]int{"revision": v.Revision + 1})
}
