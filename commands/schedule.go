package commands

import (
	"app/actions"
	"context"

	"go.laravel.com/schedule"
)

func Schedule(ctx context.Context, s *schedule.Schedule) {
	s.Command("inspire").Hourly()
	s.Call("expire-generations", actions.ExpireGenerations).EveryMinute()
}
