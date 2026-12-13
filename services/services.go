package services

import (
	"context"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/config"
)

type Services struct {
	Accounts, AI, Billing                                         bool
	MaxProjects, MaxSets, MaxBytes                                int
	StripeKey, Webhook, Price, URL, OpenAI, Model, RecognitionURL string
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		Accounts: env.Bool("ACCOUNTS_ENABLED", true),
		AI:       env.Bool("AI_ENABLED", false), Billing: env.Bool("BILLING_ENABLED", false),
		MaxProjects: env.Int("PLANNER_PROJECTS", 100), MaxSets: env.Int("PLANNER_SETS", 100), MaxBytes: env.Int("PLANNER_BYTES", 1000000000),
		RecognitionURL: "https://api.openai.com/v1/chat/completions",
		StripeKey:      env.String("STRIPE_SECRET", ""),
		Webhook:        env.String("STRIPE_WEBHOOK_SECRET", ""),
		Price:          env.String("STRIPE_TEST_PRICE", ""),
		URL:            env.String("APP_URL", "http://localhost:8000"),
		OpenAI:         env.String("OPENAI_API_KEY", ""),
		Model:          env.String("PLANNER_MODEL", "gpt-4.1"),
	}
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}

func (s *Services) CheckoutEnabled() bool {
	return strings.HasPrefix(s.StripeKey, "sk_test_") && s.Price != "" && s.Webhook != ""
}
