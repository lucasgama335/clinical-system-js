CREATE TYPE "public"."clinical_evolution_grant_target_type" AS ENUM('author', 'department');--> statement-breakpoint
CREATE TABLE "clinical_evolution_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grantee_user_id" uuid NOT NULL,
	"patient_id" uuid,
	"target_type" "clinical_evolution_grant_target_type" NOT NULL,
	"target_author_id" uuid,
	"target_department_id" uuid,
	"expires_at" timestamp with time zone,
	"reason" varchar(300),
	"granted_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clinical_evolution_access_grants" ADD CONSTRAINT "clinical_evolution_access_grants_grantee_user_id_users_id_fk" FOREIGN KEY ("grantee_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_evolution_access_grants" ADD CONSTRAINT "clinical_evolution_access_grants_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_evolution_access_grants" ADD CONSTRAINT "clinical_evolution_access_grants_target_author_id_users_id_fk" FOREIGN KEY ("target_author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_evolution_access_grants" ADD CONSTRAINT "clinical_evolution_access_grants_target_department_id_departments_id_fk" FOREIGN KEY ("target_department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_evolution_access_grants" ADD CONSTRAINT "clinical_evolution_access_grants_granted_by_id_users_id_fk" FOREIGN KEY ("granted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evolution_grants_grantee_patient_idx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","patient_id","expires_at");--> statement-breakpoint
CREATE INDEX "evolution_grants_grantee_target_author_idx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","target_author_id");--> statement-breakpoint
CREATE INDEX "evolution_grants_grantee_target_dept_idx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","target_department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evolution_grants_global_author_uidx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","target_author_id") WHERE "clinical_evolution_access_grants"."patient_id" IS NULL AND "clinical_evolution_access_grants"."target_type" = 'author';--> statement-breakpoint
CREATE UNIQUE INDEX "evolution_grants_global_dept_uidx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","target_department_id") WHERE "clinical_evolution_access_grants"."patient_id" IS NULL AND "clinical_evolution_access_grants"."target_type" = 'department';--> statement-breakpoint
CREATE UNIQUE INDEX "evolution_grants_patient_author_uidx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","patient_id","target_author_id") WHERE "clinical_evolution_access_grants"."patient_id" IS NOT NULL AND "clinical_evolution_access_grants"."target_type" = 'author';--> statement-breakpoint
CREATE UNIQUE INDEX "evolution_grants_patient_dept_uidx" ON "clinical_evolution_access_grants" USING btree ("grantee_user_id","patient_id","target_department_id") WHERE "clinical_evolution_access_grants"."patient_id" IS NOT NULL AND "clinical_evolution_access_grants"."target_type" = 'department';