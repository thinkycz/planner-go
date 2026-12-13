package accounts

import (
	"app/actions"
	"app/handlers/accountinput"
	"app/handlers/sessions"
	"app/models"
	"context"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
)

type deletion struct {
	CurrentPassword string `json:"current_password"`
}

func (f *deletion) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.CurrentPassword, accountinput.Required, rule.Message(auth.CurrentPassword, "invalidCurrentPassword")))
}
func Destroy(r *web.Request) *web.Response {
	if _, e := r.Validate[deletion](); e != nil {
		return web.Fail(e)
	}
	uid := models.CurrentUser(r).ID
	err := db.Transaction(r, func(ctx context.Context) error {
		if e := actions.LockOwner(ctx, uid); e != nil {
			return e
		}
		if _, e := db.Exec(ctx, `insert into import_cleanup(path)
 select source from projects where user_id=? and source<>''
 union select source from generations where user_id=? and source<>''
 on conflict do nothing`, uid, uid); e != nil {
			return e
		}
		_, e := db.Exec(ctx, "delete from users where id=?", uid)
		return e
	})
	if err != nil {
		return web.Fail(err)
	}
	return sessions.Destroy(r)
}
