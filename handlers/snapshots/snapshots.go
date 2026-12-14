package snapshots

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"time"

	"app/models"

	"go.laravel.com/cache"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

// The editing key stays with the guest. Only its digest appears in the viewing URL.
func token(key string) string {
	sum := sha256.Sum256([]byte(key))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func Store(r *web.Request) *web.Response {
	input, err := r.JSON[struct {
		Key  string      `json:"key"`
		Plan models.Plan `json:"plan"`
	}]()
	if err != nil {
		return web.Fail(err)
	}
	p := input.Plan
	p.Reference = nil
	p.Diagnostics = nil
	p.ClearanceGuides = nil
	p.ReviewSettings = nil
	if len(input.Key) != 36 || !models.ValidID.MatchString(input.Key) || !p.Valid() {
		return web.Abort(422)
	}
	document, err := json.Marshal(p)
	if err != nil {
		return web.Fail(err)
	}
	if len(document) > 512<<10 {
		return web.Abort(413)
	}
	id := token(input.Key)
	const lifetime = 30 * 24 * time.Hour
	if err := cache.Put(r, "snapshot:"+id, string(document), lifetime); err != nil {
		return web.Fail(err)
	}
	return web.JSON(map[string]any{"token": id, "expires": time.Now().Add(lifetime).UTC()})
}

func Show(r *web.Request) *web.Response {
	id := r.PathValue("token")
	if len(id) != 43 || !models.ValidID.MatchString(id) {
		return web.Abort(404)
	}
	document, ok, err := cache.Get[string](r, "snapshot:"+id)
	if err != nil {
		return web.Fail(err)
	}
	if !ok {
		return web.Abort(404)
	}
	return inertia.Render("Dashboard", inertia.Props{"shared": document, "snapshot": true})
}

func Destroy(r *web.Request) *web.Response {
	input, err := r.JSON[struct {
		Key string `json:"key"`
	}]()
	if err != nil {
		return web.Fail(err)
	}
	id := r.PathValue("token")
	if len(input.Key) != 36 || token(input.Key) != id {
		return web.Abort(404)
	}
	if err := cache.Forget(r, "snapshot:"+id); err != nil {
		return web.Fail(err)
	}
	return web.JSON(map[string]bool{"revoked": true})
}
