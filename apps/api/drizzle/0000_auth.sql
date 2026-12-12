CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"public_key" "bytea" NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devices_public_key_unique" UNIQUE("public_key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"matric" text,
	"pin_hash" text NOT NULL,
	"role" text NOT NULL,
	"business_name" text,
	"frozen_at" timestamp with time zone,
	"frozen_reason" text,
	"failed_pin_count" integer DEFAULT 0 NOT NULL,
	"pin_locked_until" timestamp with time zone,
	"telegram_chat_id" bigint,
	"bank_code" text,
	"bank_name" text,
	"bank_account_number" text,
	"bank_account_name" text,
	"last_sync_at" timestamp with time zone,
	"last_sync_pending_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_phone_unique" UNIQUE("phone"),
	CONSTRAINT "users_telegram_chat_id_unique" UNIQUE("telegram_chat_id"),
	CONSTRAINT "users_role_check" CHECK ("users"."role" in ('student','vendor','admin'))
);
--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devices_user_idx" ON "devices" USING btree ("user_id");