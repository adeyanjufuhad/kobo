CREATE TABLE "nudges_sent" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"rule" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nudges_sent_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "nudges_sent" ADD CONSTRAINT "nudges_sent_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;