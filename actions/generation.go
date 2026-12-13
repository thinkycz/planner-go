package actions

import (
	"app/models"
	"app/services"
	"context"
	"encoding/json"
	"errors"
	"go.laravel.com/db"
	"go.laravel.com/storage"
)

type Generation struct {
	ID, Source, Purpose, Status string
	UserID                      int64
	Furnish, Expired            bool
	Known                       float64
}

var Conflict = errors.New("import is no longer available")

func Finish(ctx context.Context, id string, p *models.Plan) error {
	if p == nil || p.Reference == nil || !p.Valid() || !p.HasFloor() {
		return FailImport(ctx, id, "geometry")
	}
	layers, count, area := Preview(p)
	if count == 0 || area < 1 {
		return FailImport(ctx, id, "geometry")
	}
	doc, e := json.Marshal(p)
	if e != nil {
		return e
	}
	issues, e := json.Marshal(p.Diagnostics)
	if e != nil {
		return e
	}
	return db.Transaction(ctx, func(tx context.Context) error {
		g, e := db.SelectOne[Generation](tx, "select status from generations where id=? for update", id)
		if e != nil || g.Status != "pending" {
			return e
		}
		_, e = db.Exec(tx, "insert into import_drafts values(?,?,?,?,?,?)", id, string(doc), layers[0], layers[1], layers[2], layers[3])
		if e != nil {
			return e
		}
		_, e = db.Exec(tx, "update generations set status='ready', expires=now()+interval '24 hours', diagnostics=?,rooms=?,area=?,elapsed=extract(epoch from now()-created_at)*1000 where id=?", string(issues), count, area, id)
		return e
	})
}
func FailImport(ctx context.Context, id, reason string) error {
	return Resolve(ctx, id, 0, "failed", reason)
}
func Resolve(ctx context.Context, id string, uid int64, target, reason string) error {
	late := false
	err := db.Transaction(ctx, func(tx context.Context) error {
		g, e := db.SelectOne[Generation](tx, "select user_id,status,source,coalesce(expires<=clock_timestamp(),false) as expired from generations where id=? for update", id)
		if e != nil {
			return e
		}
		if uid != 0 && g.UserID != uid {
			return Conflict
		}
		if g.Status == target {
			return nil
		}
		if target == "failed" {
			if g.Status != "pending" {
				return nil
			}
		} else if g.Status != "ready" {
			return Conflict
		} else if g.Expired {
			late = target != "expired"
			target = "expired"
		} else if target == "expired" && services.From(ctx).AI && services.From(ctx).Billing {
			return Conflict
		}
		if target == "accepted" {
			_, e = db.Exec(tx, "insert into projects(id,user_id,revision,document,source) select id,?,1,document,? from import_drafts where id=?", g.UserID, g.Source, id)
			if e != nil {
				return e
			}
			_, e = db.Exec(tx, "insert into revisions(project_id,revision,document) values(?,1,(select document from import_drafts where id=?))", id, id)
			if e != nil {
				return e
			}
			_, e = db.Exec(tx, "insert into credits(user_id,amount,reason,event) values(?,0,'accepted',?)", g.UserID, "accept:"+id)
		} else {
			_, e = db.Exec(tx, "insert into credits(user_id,amount,reason,event) values(?,1,'refund',?)", g.UserID, "refund:"+id)
			if e != nil {
				return e
			}
			_, e = db.Exec(tx, "insert into import_cleanup values(?) on conflict do nothing", g.Source)
		}
		if e != nil {
			return e
		}
		if _, e = db.Exec(tx, "delete from import_drafts where id=?", id); e != nil {
			return e
		}
		_, e = db.Exec(tx, "update generations set status=?,reason=?,diagnostics='[]' where id=?", target, reason, id)
		return e
	})
	if err == nil && late {
		return Conflict
	}
	return err
}
func ExpireGenerations(ctx context.Context) error {
	rows, e := db.Select[Generation](ctx, "select id,status from generations where (status in ('pending','ready') and ?) or (status='pending' and created_at<now()-interval '30 minutes') or (status='ready' and expires<=now()) limit 100", !services.From(ctx).AI || !services.From(ctx).Billing)
	if e != nil {
		return e
	}
	for _, g := range rows {
		if g.Status == "ready" {
			e = Resolve(ctx, g.ID, 0, "expired", "")
		} else {
			e = FailImport(ctx, g.ID, "timeout")
		}
		if e != nil && !errors.Is(e, Conflict) {
			return e
		}
	}
	paths, e := db.Select[struct{ Path string }](ctx, "select path from import_cleanup order by random() limit 100")
	if e != nil {
		return e
	}
	var last error
	for _, p := range paths {
		if e = storage.Delete(ctx, p.Path); e == nil {
			_, e = db.Exec(ctx, "delete from import_cleanup where path=?", p.Path)
		}
		if e != nil {
			last = e
		}
	}
	return last
}
