package routes

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/handlers/accounts"
	"app/handlers/checkpoints"
	"app/handlers/credits"
	"app/handlers/dashboard"
	"app/handlers/favorites"
	"app/handlers/generations"
	"app/handlers/passwordlinks"
	"app/handlers/passwordresets"
	"app/handlers/projects"
	"app/handlers/purchases"
	"app/handlers/registrations"
	"app/handlers/restorations"
	"app/handlers/revisions"
	"app/handlers/sessions"
	"app/handlers/sets"
	"app/handlers/settings"
	"app/handlers/shares"
	"app/handlers/snapshots"
	"app/handlers/verification"
	"app/models"
	"app/services"
)

func Web(route *routing.Router, _ *config.Config) {
	route.Get("/", dashboard.Home)
	route.Get("/help", dashboard.Help)
	route.Get("/privacy", dashboard.Help)
	route.Get("/terms", dashboard.Help)
	route.Get("/editor", dashboard.Show)
	route.Get("/s/{token}", snapshots.Show)
	route.Post("/snapshots", snapshots.Store).
		Limits(web.Limits{Fields: 50_000, Body: 1 << 20}).
		Middleware(
			middleware.ThrottlePerMinute(6).WithBucket("guest-snapshot"),
			middleware.ThrottlePerDay(200).WithBucket("guest-snapshot-day"),
			middleware.ThrottlePerDay(500).WithBucket("snapshot-total").Globally(),
		)
	route.Delete("/snapshots/{token}", snapshots.Destroy).Middleware(middleware.ThrottlePerMinute(30).WithBucket("guest-revoke"))
	route.Middleware(web.MiddlewareFunc(requireAccounts)).Group(accountRoutes)
	route.Fallback(func(*web.Request) *web.Response { return web.Abort(http.StatusNotFound) })
}
func requireAccounts(r *web.Request, next web.Next) *web.Response {
	if !services.From(r).Accounts {
		return web.Abort(404)
	}
	return next(r)
}
func accountRoutes(route *routing.Router) {
	route.Get("/view/{token}", shares.Show)

	route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
		route.Get("/login", sessions.Create).Name("login")
		route.Post("/login", sessions.Store).
			Middleware(middleware.ThrottlePerMinute(30).WithBucket("login"))
		route.Get("/register", registrations.Create)
		route.Post("/register", registrations.Store).
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("registration"))
		route.Get("/forgot-password", passwordlinks.Create).Name("password.request")
		route.Post("/forgot-password", passwordlinks.Store).
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("password-link"))
		route.Get("/reset-password/{token}", passwordresets.Create).Name("password.reset")
		route.Get("/reset-password", func(*web.Request) *web.Response {
			return web.RedirectRoute("password.request")
		})
		route.Post("/reset-password", passwordresets.Store).
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("password-reset"))
	})

	route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
		route.Middleware(web.MiddlewareFunc(billing)).Group(func(route *routing.Router) {
			route.Get("/credits", credits.Index)
			route.Post("/purchases", purchases.Store).Middleware(middleware.ThrottlePerMinute(10).WithBucket("checkout"))
		})
		route.Middleware(web.MiddlewareFunc(recognition)).Group(func(route *routing.Router) {
			route.Post("/generations", generations.Store).Middleware(middleware.ThrottlePerMinute(10).WithBucket("recognition"))
			route.Get("/generations/{id}", generations.Show)
			route.Get("/generations", generations.Index)
			route.Get("/generations/{id}/preview/{layer}", generations.Preview)
			route.Post("/generations/{id}/accept", generations.Decision("accepted"))
			route.Post("/generations/{id}/reject", generations.Decision("rejected"))
		})
		route.Middleware(web.MiddlewareFunc(verified)).Group(func(route *routing.Router) {
			route.Get("/storage-usage", sets.Usage)
			route.Get("/furniture-sets", sets.Index)
			route.Put("/furniture-sets/{id}", sets.Update)
			route.Delete("/furniture-sets/{id}", sets.Destroy)
			route.Get("/editor/{id}", projects.Edit)
			route.Put("/projects/{id}/favorite", favorites.Update)
			route.Get("/projects", projects.Index)
			route.Get("/projects/{id}/revisions", revisions.Index)
			route.Get("/projects/{id}/revisions/{revision}", revisions.Show)
			route.Post("/projects/{id}/checkpoints", checkpoints.Store)
			route.Post("/projects/{id}/restorations", restorations.Store)
			route.Get("/projects/{id}", projects.Show)
			route.Put("/projects/{id}", projects.Update)
			route.Delete("/projects/{id}", projects.Destroy)
			route.Post("/projects/{id}/share", shares.Store)
			route.Delete("/projects/{id}/share", shares.Destroy)
		})
		route.Post("/logout", sessions.Destroy)
		route.Get("/dashboard", dashboard.Show).Name("dashboard")
		route.Delete("/account", accounts.Destroy).Middleware(middleware.ThrottlePerMinute(6).WithBucket("account-delete"))
		route.Get("/settings", settings.Edit).Name("settings.edit")
		route.Post("/settings/profile", settings.Update)
		route.Post("/settings/password", settings.UpdatePassword).
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("password-change"))
		route.Get("/verify-email", verification.Create).Name("verification.notice")
		route.Post("/verify-email", verification.Store).
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("verification-send"))
		route.Get("/email/verify/{id}/{hash}", verification.Show).Name("verification.verify").
			Middleware(middleware.ThrottlePerMinute(6).WithBucket("verification-link"))
	})

}

func billing(r *web.Request, next web.Next) *web.Response {
	if !services.From(r).Accounts || !services.From(r).Billing {
		return web.Abort(404)
	}
	return next(r)
}
func recognition(r *web.Request, next web.Next) *web.Response {
	if !services.From(r).AI {
		return web.Abort(404)
	}
	return billing(r, next)
}
func verified(r *web.Request, next web.Next) *web.Response {
	if models.CurrentUser(r).EmailVerifiedAt == nil {
		return web.Abort(403)
	}
	return next(r)
}
