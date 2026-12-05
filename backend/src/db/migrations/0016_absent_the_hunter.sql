CREATE TABLE IF NOT EXISTS "pull_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"host" varchar(20) NOT NULL,
	"repo" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"state" varchar(20) NOT NULL,
	"author_is_me" boolean DEFAULT false NOT NULL,
	"approved_by_me" boolean DEFAULT false NOT NULL,
	"approved_at" timestamp with time zone,
	"source_branch" text,
	"created_at_host" timestamp with time zone NOT NULL,
	"updated_at_host" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pull_requests_host_repo_number" UNIQUE("host","repo","number")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_pull_requests" (
	"task_id" integer NOT NULL,
	"pull_request_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_pull_requests_task_id_pull_request_id_pk" PRIMARY KEY("task_id","pull_request_id")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "repo_hosts" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "pr_auto_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "merge_prompt_dismissed_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "task_pull_requests" ADD CONSTRAINT "task_pull_requests_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "task_pull_requests" ADD CONSTRAINT "task_pull_requests_pull_request_id_pull_requests_id_fk" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
