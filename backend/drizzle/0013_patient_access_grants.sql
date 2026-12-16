CREATE TABLE "patient_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grantee_user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"expires_at" timestamp with time zone,
	"reason" varchar(300),
	"granted_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_access_grants" ADD CONSTRAINT "patient_access_grants_grantee_user_id_users_id_fk" FOREIGN KEY ("grantee_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_access_grants" ADD CONSTRAINT "patient_access_grants_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_access_grants" ADD CONSTRAINT "patient_access_grants_granted_by_id_users_id_fk" FOREIGN KEY ("granted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_access_grants_grantee_patient_uidx" ON "patient_access_grants" USING btree ("grantee_user_id","patient_id");--> statement-breakpoint
CREATE INDEX "patient_access_grants_grantee_expires_idx" ON "patient_access_grants" USING btree ("grantee_user_id","expires_at");--> statement-breakpoint
CREATE INDEX "patient_access_grants_patient_idx" ON "patient_access_grants" USING btree ("patient_id");