ALTER TABLE "task_pull_requests" ADD COLUMN "kind" varchar(10) DEFAULT 'work' NOT NULL;--> statement-breakpoint
-- Every link so far came from auto-linking agent follow-ups by source_ref: they record where the task was found.
UPDATE "task_pull_requests" SET "kind" = 'origin';
