ALTER TABLE "projects" ADD COLUMN "repos" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "created_by" varchar(100);--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "source_ref" text;