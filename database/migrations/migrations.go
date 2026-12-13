package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000002_create_jobs_table", Run: createJobsTable},
	{Name: "0001_01_01_000003_add_locale_to_users", Run: addLocaleToUsers},
	{Name: "2026_12_13_000000_planner", Run: createPlanner},
	{Name: "2026_12_13_000001_project_gallery", Run: gallery},
	{Name: "2026_12_13_000002_version_history", Run: versionHistory},
	{Name: "2026_12_13_000003_import_review", Run: importReview},
	{Name: "2026_12_13_000004_free_beta", Run: freeBeta},
}
