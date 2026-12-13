package credits

import (
	"app/models"
	"app/services"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

type Entry struct {
	Amount int    `json:"amount"`
	Reason string `json:"reason"`
	Date   string `json:"date"`
}

func Index(r *web.Request) *web.Response {
	uid := models.CurrentUser(r).ID
	rows, e := db.Select[Entry](r, "select amount,reason,to_char(created_at,'YYYY-MM-DD') as date from credits where user_id=? order by id desc limit 100", uid)
	if e != nil {
		return web.Fail(e)
	}
	total, e := db.SelectOne[struct{ Balance, Reserved int }](r, "select coalesce(sum(amount),0) as balance,(select count(*) from generations where user_id=? and status in ('pending','ready')) as reserved from credits where user_id=?", uid, uid)
	if e != nil {
		return web.Fail(e)
	}
	cfg := services.From(r)
	return web.JSON(map[string]any{"reserved": total.Reserved, "balance": total.Balance, "history": rows, "checkout": cfg.CheckoutEnabled(), "ai": cfg.OpenAI != ""})
}
