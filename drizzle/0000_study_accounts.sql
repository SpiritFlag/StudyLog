CREATE TABLE "studylog_accounts" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"state" jsonb NOT NULL
);
