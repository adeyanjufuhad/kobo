CREATE TABLE "ai_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"route" text NOT NULL,
	"model" text NOT NULL,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"status" text NOT NULL,
	"remaining_tokens_per_min" integer,
	"latency_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_calls_route_check" CHECK ("ai_calls"."route" in ('assistant','fraud')),
	CONSTRAINT "ai_calls_status_check" CHECK ("ai_calls"."status" in ('ok','rate_limited','error'))
);
--> statement-breakpoint
CREATE INDEX "ai_calls_user_day_idx" ON "ai_calls" USING btree ("user_id","created_at");