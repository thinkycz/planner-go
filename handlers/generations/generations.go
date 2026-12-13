package generations

import (
	"app/actions"
	"app/jobs"
	"app/models"
	"app/services"
	"context"
	"crypto/rand"
	"errors"
	"go.laravel.com/db"
	"go.laravel.com/queue"
	"go.laravel.com/storage"
	"go.laravel.com/web"
	"strings"
	"time"
)

type Input struct {
	Known   float64 `json:"known"`
	ID      string  `json:"id"`
	Src     string  `json:"src"`
	Purpose string  `json:"purpose"`
	Furnish bool    `json:"furnish"`
	Consent bool    `json:"consent"`
}

func Store(r *web.Request) *web.Response {
	f, e := r.JSON[Input]()
	if e != nil {
		return web.Fail(e)
	}
	b := models.Preview(f.Src)
	if (f.Known != 0 && f.Known < .1) || f.Known > 2000 || !f.Consent || b == nil || !models.ValidID.MatchString(f.ID) || strings.TrimSpace(f.Purpose) == "" || len(f.Purpose) > 256 {
		return web.Abort(422)
	}
	if services.From(r).OpenAI == "" {
		return web.Abort(503)
	}
	uid := models.CurrentUser(r).ID
	path := "imports/" + rand.Text() + ".jpg"
	reserved, duplicate, stored, limited := false, false, false, false
	e = db.Transaction(r, func(tx context.Context) error {
		if _, e := db.SelectOne[struct{ ID int64 }](tx, "select id from users where id=? for update", uid); e != nil {
			return e
		}
		rows, e := db.Select[actions.Generation](tx, "select id from generations where id=? and user_id=?", f.ID, uid)
		if e != nil {
			return e
		}
		if len(rows) > 0 {
			duplicate = true
			return nil
		}
		clash, e := db.Select[actions.Generation](tx, "select id from projects where id=? union select id from generations where id=?", f.ID, f.ID)
		if e != nil {
			return e
		}
		if len(clash) > 0 {
			return actions.Conflict
		}
		nreq, e := db.SelectOne[struct{ N int }](tx, "select count(*) as n from generations where user_id=? and created_at>now()-interval '24 hours'", uid)
		if e != nil {
			return e
		}
		if nreq.N >= 3 {
			limited = true
			return nil
		}
		result, e := db.Exec(tx, "insert into credits(user_id,amount,reason,event) select ?,-1,'generation',? where (select coalesce(sum(amount),0) from credits where user_id=?)>0", uid, "reserve:"+f.ID, uid)
		if e != nil {
			return e
		}
		n, e := result.RowsAffected()
		if e != nil || n == 0 {
			return e
		}
		if e = storage.Put(tx, path, b); e != nil {
			return e
		}
		stored = true
		_, e = db.Exec(tx, "insert into generations(id,user_id,source,purpose,furnish,status,known) values(?,?,?,?,?,'pending',?)", f.ID, uid, path, f.Purpose, f.Furnish, f.Known)
		reserved = e == nil
		return e
	})
	if e != nil {
		if errors.Is(e, actions.Conflict) {
			return web.Abort(409)
		}
		if stored {
			_ = storage.Delete(r, path)
		}
		return web.Fail(e)
	}
	if limited {
		return web.Abort(429)
	}
	if !reserved && !duplicate {
		return web.Abort(402)
	}
	if reserved {
		if _, e = queue.Dispatch(r, jobs.Generate{ID: f.ID}); e != nil {
			if err := actions.FailImport(r, f.ID, "queue"); err != nil {
				return web.Fail(err)
			}
			return web.Fail(e)
		}
	}
	return web.JSON(true)
}

type Summary struct {
	ID      string     `json:"id"`
	Status  string     `json:"status"`
	Purpose string     `json:"purpose"`
	Stage   string     `json:"stage"`
	Reason  string     `json:"reason"`
	Created time.Time  `json:"created" db:"created"`
	Expires *time.Time `json:"expires"`
	Area    float64    `json:"area"`
	Rooms   int        `json:"rooms"`
	Issues  int        `json:"issues"`
}

const columns = "select id,status,purpose,stage,reason,created_at as created,expires,area,rooms,coalesce(json_array_length(nullif(diagnostics,'null')::json),0) as issues from generations where user_id=?"

func Index(r *web.Request) *web.Response {
	rows, e := db.Select[Summary](r, columns+" order by created_at desc limit 50", models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(append([]Summary{}, rows...)).WithHeader("Cache-Control", "private, no-store")
}
func Show(r *web.Request) *web.Response {
	rows, e := db.Select[Summary](r, columns+" and id=?", models.CurrentUser(r).ID, r.PathValue("id"))
	if e != nil {
		return web.Fail(e)
	}
	if len(rows) == 0 {
		return web.Abort(404)
	}
	return web.JSON(rows[0]).WithHeader("Cache-Control", "private, no-store")
}
func Preview(r *web.Request) *web.Response {
	layer := r.PathValue("layer")
	switch layer {
	case "walls", "openings", "furniture", "issues", "source":
	default:
		return web.Abort(404)
	}
	col := layer
	if layer == "source" {
		col = "''::bytea"
	}
	rows, e := db.Select[struct {
		Data   []byte
		Source string
	}](r, "select "+col+" as data,source from generations join import_drafts using(id) where user_id=? and id=? and status='ready' and expires>now()", models.CurrentUser(r).ID, r.PathValue("id"))
	if e != nil {
		return web.Fail(e)
	}
	if len(rows) == 0 {
		return web.Abort(404)
	}
	data, mime := rows[0].Data, "image/png"
	if layer == "source" {
		data, e = storage.Get(r, rows[0].Source)
		if e != nil {
			return web.Fail(e)
		}
		mime = "image/jpeg"
	}
	return web.Text(string(data)).WithHeader("Content-Type", mime).WithHeader("Cache-Control", "private, no-store").WithHeader("X-Content-Type-Options", "nosniff")
}
func Decision(status string) func(*web.Request) *web.Response {
	return func(r *web.Request) *web.Response {
		uid, id := models.CurrentUser(r).ID, r.PathValue("id")
		g, e := db.Select[actions.Generation](r, "select id from generations where user_id=? and id=?", uid, id)
		if e != nil {
			return web.Fail(e)
		}
		if len(g) == 0 {
			return web.Abort(404)
		}
		e = actions.Resolve(r, id, uid, status, "")
		if errors.Is(e, actions.Conflict) {
			return web.Abort(409)
		}
		if e != nil {
			return web.Fail(e)
		}
		return web.JSON(true)
	}
}
