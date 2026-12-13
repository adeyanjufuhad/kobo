CREATE TABLE "allowances" (
	"id" "bytea" PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"amount_kobo" bigint NOT NULL,
	"max_payment_kobo" bigint NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"settled_kobo" bigint DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"closing_seq" integer,
	"released_kobo" bigint,
	"released_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "conflicting_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"allowance_id" "bytea" NOT NULL,
	"seq" integer NOT NULL,
	"token" text NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"vendor_id" uuid NOT NULL,
	"amount_kobo" bigint NOT NULL,
	"conflicts_with" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conflicting_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "payment_tokens" (
	"allowance_id" "bytea" NOT NULL,
	"seq" integer NOT NULL,
	"token" text NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"payer_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"amount_kobo" bigint NOT NULL,
	"fee_kobo" bigint NOT NULL,
	"created_at_device" timestamp with time zone NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"settled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_tokens_allowance_id_seq_pk" PRIMARY KEY("allowance_id","seq")
);
--> statement-breakpoint
ALTER TABLE "allowances" ADD CONSTRAINT "allowances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allowances" ADD CONSTRAINT "allowances_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflicting_tokens" ADD CONSTRAINT "conflicting_tokens_vendor_id_users_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_tokens" ADD CONSTRAINT "payment_tokens_allowance_id_allowances_id_fk" FOREIGN KEY ("allowance_id") REFERENCES "public"."allowances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_tokens" ADD CONSTRAINT "payment_tokens_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_tokens" ADD CONSTRAINT "payment_tokens_vendor_id_users_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_tokens" ADD CONSTRAINT "payment_tokens_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "allowances_device_open_idx" ON "allowances" USING btree ("device_id") WHERE "allowances"."closed_at" is null and "allowances"."released_at" is null;--> statement-breakpoint
CREATE INDEX "allowances_user_idx" ON "allowances" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "conflicting_tokens_vendor_idx" ON "conflicting_tokens" USING btree ("vendor_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_tokens_vendor_day_idx" ON "payment_tokens" USING btree ("vendor_id","settled_at");--> statement-breakpoint
CREATE INDEX "payment_tokens_payer_idx" ON "payment_tokens" USING btree ("payer_id");