package actions

import (
	"app/services"
	"context"
	"errors"
	"go.laravel.com/db"
	"go.laravel.com/storage"
)

var ErrQuota = errors.New("storage limit reached")

type Usage struct {
	Projects    int `json:"projects"`
	Sets        int `json:"sets"`
	Bytes       int `json:"bytes"`
	MaxProjects int `json:"maxProjects"`
	MaxSets     int `json:"maxSets"`
	MaxBytes    int `json:"maxBytes"`
}

func LockOwner(ctx context.Context, uid int64) error {
	_, err := db.Exec(ctx, "select id from users where id=? for update", uid)
	return err
}
func StorageUsage(ctx context.Context, uid int64) (Usage, error) {
	// Measure pre-migration tracing files once.
	rows, e := db.Select[struct{ ID, Source string }](ctx, "select id,source from projects where user_id=? and source<>'' and source_bytes=0", uid)
	if e != nil {
		return Usage{}, e
	}
	for _, r := range rows {
		data, e := storage.Get(ctx, r.Source)
		if e != nil {
			return Usage{}, e
		}
		if _, e = db.Exec(ctx, "update projects set source_bytes=? where id=? and user_id=?", len(data), r.ID, uid); e != nil {
			return Usage{}, e
		}
	}
	u, e := db.SelectOne[Usage](ctx, `select count(*) projects,
 (select count(*) from furniture_sets where user_id=?) sets,
 (coalesce(sum(octet_length(document)+octet_length(thumbnail)+source_bytes),0)
 +coalesce((select sum(octet_length(r.document)+octet_length(r.label)) from revisions r join projects p on r.project_id=p.id where p.user_id=?),0)
 +coalesce((select sum(octet_length(items)+octet_length(name)) from furniture_sets where user_id=?),0))::bigint bytes
 from projects where user_id=?`, uid, uid, uid, uid)
	s := services.From(ctx)
	u.MaxProjects, u.MaxSets, u.MaxBytes = s.MaxProjects, s.MaxSets, s.MaxBytes
	return u, e
}
func CheckUsage(ctx context.Context, uid int64) error {
	u, e := StorageUsage(ctx, uid)
	if e != nil {
		return e
	}
	if u.Projects > u.MaxProjects || u.Sets > u.MaxSets || u.Bytes > u.MaxBytes {
		return ErrQuota
	}
	return nil
}
