CREATE TABLE "card_topups" (
	"reference" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"amount_kobo" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_topups_amount_positive" CHECK ("card_topups"."amount_kobo" > 0)
);
--> statement-breakpoint
ALTER TABLE "card_topups" ADD CONSTRAINT "card_topups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_topups_user_idx" ON "card_topups" USING btree ("user_id");