package projects

import (
	"app/actions"
	"app/models"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"go.laravel.com/inertia"
	"strings"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/storage"
	"go.laravel.com/web"
)

type Project struct {
	ID        string    `json:"id"`
	Revision  int       `json:"revision"`
	Document  string    `json:"document"`
	UpdatedAt time.Time `json:"updated"`
	Source    string    `json:"-"`
	Token     string    `json:"token"`
}

type Summary struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Revision  int       `json:"revision"`
	Favorite  bool      `json:"favorite"`
	Area      *float64  `json:"area"`
	Thumbnail string    `json:"thumbnail"`
	UpdatedAt time.Time `json:"updated"`
	Token     string    `json:"token"`
}

func Index(r *web.Request) *web.Response {
	input, e := r.Query[struct {
		Offset int `json:"offset"`
	}]()
	if e != nil {
		return web.Fail(e)
	}
	rows, err := db.Select[Summary](r, "select id,revision,document::jsonb->>'name' as name,favorite,area,thumbnail,updated_at,coalesce(share_token,'') as token from projects where user_id=? order by updated_at desc,id limit 40 offset ?", models.CurrentUser(r).ID, max(0, input.Offset))
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(rows)
}
func Edit(r *web.Request) *web.Response {
	row, e := db.SelectOne[struct{ ID string }](r, "select id from projects where id=? and user_id=?", r.PathValue("id"), models.CurrentUser(r).ID)
	if e != nil {
		return web.Fail(e)
	}
	return inertia.Render("Dashboard", inertia.Props{"projectID": row.ID})
}
func Show(r *web.Request) *web.Response {
	row, err := db.SelectOne[Project](r, "select id,revision,document,source,updated_at,coalesce(share_token,'') as token from projects where user_id=? and id=?", models.CurrentUser(r).ID, r.PathValue("id"))
	if err != nil {
		return web.Fail(err)
	}
	src := ""
	if row.Source != "" {
		b, e := storage.Get(r, row.Source)
		if e != nil {
			return web.Fail(e)
		}
		src = models.JPEG + base64.StdEncoding.EncodeToString(b)
	}
	return web.JSON(map[string]any{"project": row, "src": src})
}

type Input struct {
	RequestID string      `json:"requestId"`
	SessionID string      `json:"sessionId"`
	Thumbnail string      `json:"thumbnail"`
	Area      *float64    `json:"area"`
	Revision  int         `json:"revision"`
	Plan      models.Plan `json:"plan"`
}

func Update(r *web.Request) *web.Response {
	input, err := r.JSON[Input]()
	if err != nil {
		return web.Fail(err)
	}
	uid, id := models.CurrentUser(r).ID, r.PathValue("id")
	p, rev := input.Plan, input.Revision
	if !actions.ValidWrite(input.RequestID, input.SessionID) || !models.ValidID.MatchString(id) || rev < 0 || !p.Valid() {
		return web.Abort(422)
	}
	if input.Thumbnail != "" && (!strings.HasPrefix(input.Thumbnail, models.JPEG) || len(input.Thumbnail) > 96000 || models.Preview(input.Thumbnail) == nil) || input.Area != nil && (*input.Area < 0 || *input.Area > 16000000) {
		return web.Abort(422)
	}
	path := ""
	var image []byte
	if ref := p.Reference; ref != nil {
		if rev == 0 {
			image = models.Preview(ref.Src)
			if image == nil {
				return web.Abort(422)
			}
			path = "plans/" + rand.Text() + ".jpg"
		}
		ref.Src = ""
	}
	doc, err := json.Marshal(p)
	if err != nil {
		return web.Fail(err)
	}
	saved, uploaded := false, false
	err = db.Transaction(r, func(ctx context.Context) error {
		if e := actions.LockOwner(ctx, uid); e != nil {
			return e
		}
		var q string
		var args []any
		if rev == 0 {
			q = "insert into projects(id,user_id,revision,document,source,source_bytes) values(?,?,1,?,?,?) on conflict do nothing"
			args = []any{id, uid, string(doc), path, len(image)}
		} else {
			q = "update projects set document=?,revision=revision+1,updated_at=now() where id=? and user_id=? and revision=? and not exists(select 1 from revisions where project_id=? and request_id=?)"
			args = []any{string(doc), id, uid, rev, id, input.RequestID}
		}
		result, e := db.Exec(ctx, q, args...)
		if e != nil {
			return e
		}
		count, e := result.RowsAffected()
		if e != nil || count == 0 {
			return e
		}
		if image != nil {
			if e = storage.Put(ctx, path, image); e != nil {
				return e
			}
			uploaded = true
		}
		_, e = db.Exec(ctx, "update projects set thumbnail=?,area=? where id=? and user_id=?", input.Thumbnail, input.Area, id, uid)
		if e != nil {
			return e
		}
		saved = true
		_, e = db.Exec(ctx, "insert into revisions(project_id,revision,document,request_id,session_id) values(?,?,?,nullif(?,''),?)", id, rev+1, string(doc), input.RequestID, input.SessionID)
		if e != nil {
			return e
		}
		return actions.CheckUsage(ctx, uid)
	})
	if err != nil {
		if uploaded {
			_ = storage.Delete(r, path)
		}
		if err == actions.ErrQuota {
			return web.Abort(413)
		}
		return web.Fail(err)
	}
	if !saved {
		return actions.Replay(r, input.RequestID, rev, "auto")
	}
	return web.JSON(map[string]int{"revision": rev + 1})
}
func Destroy(r *web.Request) *web.Response {
	row, err := db.SelectOne[Project](r, "delete from projects where id=? and user_id=? returning source", r.PathValue("id"), models.CurrentUser(r).ID)
	if err != nil {
		return web.Fail(err)
	}
	if row.Source != "" {
		if err = storage.Delete(r, row.Source); err != nil {
			return web.Fail(err)
		}
	}
	return web.JSON(true)
}
