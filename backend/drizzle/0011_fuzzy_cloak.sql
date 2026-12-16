CREATE TYPE "public"."appointment_grant_access_level" AS ENUM('read', 'manage');--> statement-breakpoint
CREATE TABLE "appointment_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grantee_user_id" uuid NOT NULL,
	"target_professional_id" uuid NOT NULL,
	"access_level" "appointment_grant_access_level" DEFAULT 'read' NOT NULL,
	"expires_at" timestamp with time zone,
	"reason" varchar(300),
	"granted_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appointment_access_grants" ADD CONSTRAINT "appointment_access_grants_grantee_user_id_users_id_fk" FOREIGN KEY ("grantee_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_access_grants" ADD CONSTRAINT "appointment_access_grants_target_professional_id_users_id_fk" FOREIGN KEY ("target_professional_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_access_grants" ADD CONSTRAINT "appointment_access_grants_granted_by_id_users_id_fk" FOREIGN KEY ("granted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_grants_grantee_target_uidx" ON "appointment_access_grants" USING btree ("grantee_user_id","target_professional_id");--> statement-breakpoint
CREATE INDEX "appointment_grants_grantee_expires_idx" ON "appointment_access_grants" USING btree ("grantee_user_id","expires_at");--> statement-breakpoint
CREATE INDEX "appointment_grants_target_idx" ON "appointment_access_grants" USING btree ("target_professional_id");