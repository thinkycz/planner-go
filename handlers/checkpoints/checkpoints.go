package checkpoints

import (
	"app/actions"
	"go.laravel.com/web"
)

func Store(r *web.Request) *web.Response { return actions.Version(r, "checkpoint") }
