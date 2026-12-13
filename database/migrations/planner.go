package migrations

import (
	"context"
	"go.laravel.com/db"
)

func createPlanner(ctx context.Context) error {
	for _, sql := range []string{
		"create table projects (id varchar(64) primary key,user_id bigint not null references users(id) on delete cascade, revision integer not null, document text not null, source text not null default '', share_token text unique,updated_at timestamptz not null default now())",
		"create index projects_recent on projects(user_id,updated_at desc)",
		"create table revisions (project_id varchar(64) references projects(id) on delete cascade,revision integer,document text not null,primary key(project_id,revision))",
		"create table credits (id bigserial primary key,user_id bigint not null references users(id) on delete cascade,amount integer not null,reason text not null,event text not null unique,created_at timestamptz not null default now())",
		"create index credits_account on credits(user_id,id)",
		"create table generations (id varchar(64) primary key,user_id bigint references users(id) on delete cascade,source text not null,purpose text not null,furnish boolean not null,status text not null,created_at timestamptz not null default now())",
		"create table purchases (id text primary key,user_id bigint not null references users(id) on delete cascade,quantity integer not null,paid boolean not null default false)",
	} {
		if _, err := db.Exec(ctx, sql); err != nil {
			return err
		}
	}
	return nil
}

func gallery(ctx context.Context) error {
	_, e := db.Exec(ctx, "alter table projects add column favorite boolean not null default false, add column area double precision, add column thumbnail text not null default ''")
	return e
}

func versionHistory(ctx context.Context) error {
	for _, q := range []string{
		"alter table revisions add column created_at timestamptz, add column label text not null default '', add column kind text not null default 'auto', add column restored_from integer, add column request_id varchar(64), add column session_id varchar(64) not null default ''",
		"alter table revisions alter column created_at set default now()",
		"create unique index revisions_request on revisions(project_id,request_id) where request_id is not null",
	} {
		if _, err := db.Exec(ctx, q); err != nil {
			return err
		}
	}
	return nil
}

func importReview(ctx context.Context) error {
	for _, sql := range []string{
		"alter table generations add column stage text not null default 'queued', add column expires timestamptz, add column reason text not null default '', add column diagnostics text not null default '[]', add column rooms integer not null default 0, add column area float8 not null default 0, add column model text not null default '', add column attempts integer not null default 0, add column tokens integer not null default 0, add column elapsed bigint not null default 0, add column known float8 not null default 0",
		"create index generation_history on generations(user_id,created_at desc)",
		"create table import_drafts(id text primary key references generations(id) on delete cascade, document text not null, walls bytea not null, openings bytea not null, furniture bytea not null, issues bytea not null)",
		"create table import_cleanup(path text primary key)",
		"update generations set status='accepted' where status='done'",
	} {
		if _, e := db.Exec(ctx, sql); e != nil {
			return e
		}
	}
	return nil
}

func freeBeta(ctx context.Context) error {
	for _, sql := range []string{
		"alter table projects add column source_bytes bigint not null default 0",
		"create table furniture_sets(user_id bigint not null references users(id) on delete cascade,id varchar(64) not null,name text not null,items text not null, primary key(user_id,id))",
	} {
		if _, e := db.Exec(ctx, sql); e != nil {
			return e
		}
	}
	return nil
}
