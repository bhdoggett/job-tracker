CREATE TABLE IF NOT EXISTS "opportunities" (
	"id" serial PRIMARY KEY NOT NULL,
	"url_key" varchar(16) NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"employer" text,
	"excerpt" text DEFAULT '' NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"duplicates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verdict" varchar(12) NOT NULL,
	"verdict_reason" text DEFAULT '' NOT NULL,
	"http_status" integer,
	"date_posted" text,
	"valid_through" text,
	"fit" varchar(10) NOT NULL,
	"fit_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answers" jsonb,
	"summary" text,
	"score" double precision,
	"gate" text,
	"scored_at" timestamp with time zone,
	"status" varchar(12) DEFAULT 'new' NOT NULL,
	"status_changed_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunities_url_key" UNIQUE("url_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"trigger" varchar(12) NOT NULL,
	"state" varchar(12) DEFAULT 'running' NOT NULL,
	"provider" varchar(20),
	"found" integer DEFAULT 0 NOT NULL,
	"added" integer DEFAULT 0 NOT NULL,
	"open" integer DEFAULT 0 NOT NULL,
	"closed" integer DEFAULT 0 NOT NULL,
	"unverified" integer DEFAULT 0 NOT NULL,
	"scored" integer DEFAULT 0 NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"queries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"candidate" text DEFAULT '' NOT NULL,
	"priorities" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"max_age_days" integer DEFAULT 60 NOT NULL,
	"auto_run_days" integer DEFAULT 7 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
