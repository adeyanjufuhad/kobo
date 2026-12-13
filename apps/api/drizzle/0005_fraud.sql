CREATE TABLE "fraud_cases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"payer_id" uuid NOT NULL,
	"allowance_id" "bytea" NOT NULL,
	"seq" integer NOT NULL,
	"evidence" jsonb NOT NULL,
	"summary" text,
	"message_to_user" text,
	"suggested_action" text,
	"confidence" text,
	"likely_innocent_reason" text,
	"review_attempts" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution" text,
	"resolution_note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fraud_cases_allowance_seq_unique" UNIQUE("allowance_id","seq"),
	CONSTRAINT "fraud_cases_suggested_action_check" CHECK ("fraud_cases"."suggested_action" in ('keep_frozen','unfreeze_with_warning','needs_human')),
	CONSTRAINT "fraud_cases_confidence_check" CHECK ("fraud_cases"."confidence" in ('low','medium','high')),
	CONSTRAINT "fraud_cases_status_check" CHECK ("fraud_cases"."status" in ('open','resolved')),
	CONSTRAINT "fraud_cases_resolution_check" CHECK ("fraud_cases"."resolution" in ('unfreeze','keep_frozen'))
);
--> statement-breakpoint
ALTER TABLE "fraud_cases" ADD CONSTRAINT "fraud_cases_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_cases" ADD CONSTRAINT "fraud_cases_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fraud_cases_status_idx" ON "fraud_cases" USING btree ("status","created_at");