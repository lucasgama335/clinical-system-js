CREATE TABLE "saved_prescription_medications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"medication" varchar(200) NOT NULL,
	"dosage" varchar(120) NOT NULL,
	"route" varchar(80),
	"frequency" varchar(160) NOT NULL,
	"duration" varchar(120) NOT NULL,
	"quantity" varchar(80),
	"instructions" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_prescription_medications" ADD CONSTRAINT "saved_prescription_medications_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_prescription_medications_owner_medication_dosage_uidx" ON "saved_prescription_medications" USING btree ("owner_user_id",lower("medication"),lower("dosage"));--> statement-breakpoint
CREATE INDEX "saved_prescription_medications_owner_medication_idx" ON "saved_prescription_medications" USING btree ("owner_user_id","medication");