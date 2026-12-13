package purchases

import (
	"app/models"
	"app/services"
	"context"
	"encoding/json"
	"github.com/stripe/stripe-go/v82"
	"github.com/stripe/stripe-go/v82/checkout/session"
	"github.com/stripe/stripe-go/v82/webhook"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"io"
)

func Store(r *web.Request) *web.Response {
	input, e := r.JSON[struct {
		Quantity int64 `json:"quantity"`
	}]()
	if e != nil {
		return web.Fail(e)
	}
	if input.Quantity != 1 && input.Quantity != 5 {
		return web.Abort(422)
	}
	cfg := services.From(r)
	if !cfg.CheckoutEnabled() {
		return web.Abort(503)
	}
	client := session.Client{B: stripe.GetBackend(stripe.APIBackend), Key: cfg.StripeKey}
	params := &stripe.CheckoutSessionParams{Mode: stripe.String("payment"), LineItems: []*stripe.CheckoutSessionLineItemParams{{Price: stripe.String(cfg.Price), Quantity: &input.Quantity}}, SuccessURL: stripe.String(cfg.URL + "/dashboard?paid=1"), CancelURL: stripe.String(cfg.URL + "/dashboard")}
	params.Context = r
	s, e := client.New(params)
	if e != nil {
		return web.Abort(502)
	}
	if s.Livemode {
		return web.Abort(502)
	}
	_, e = db.Exec(r, "insert into purchases(id,user_id,quantity) values(?,?,?)", s.ID, models.CurrentUser(r).ID, input.Quantity)
	if e != nil {
		return web.Fail(e)
	}
	return web.JSON(map[string]string{"url": s.URL})
}
func Webhook(r *web.Request) *web.Response {
	secret := services.From(r).Webhook
	if secret == "" {
		return web.Abort(503)
	}
	b, e := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if e != nil {
		return web.Abort(400)
	}
	event, e := webhook.ConstructEventWithOptions(b, r.Header.Get("Stripe-Signature"), secret, webhook.ConstructEventOptions{IgnoreAPIVersionMismatch: true})
	if e != nil || event.Livemode {
		return web.Abort(400)
	}
	if event.Type == "checkout.session.completed" || event.Type == "checkout.session.async_payment_succeeded" {
		var s stripe.CheckoutSession
		if json.Unmarshal(event.Data.Raw, &s) != nil || s.Livemode {
			return web.Abort(400)
		}
		if s.PaymentStatus == "paid" && s.Mode == "payment" {
			if e = Fulfill(r, s.ID); e != nil {
				return web.Fail(e)
			}
		}
	}
	return web.JSON(true)
}
func Fulfill(ctx context.Context, id string) error {
	_, e := db.Exec(ctx, "with paid as (update purchases set paid=true where id=? and not paid returning user_id,quantity,id) insert into credits(user_id,amount,reason,event) select user_id,quantity,'purchase','purchase:'||id from paid", id)
	return e
}
