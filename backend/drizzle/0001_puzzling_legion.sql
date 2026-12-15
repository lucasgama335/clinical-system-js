CREATE TYPE "public"."patient_biological_sex" AS ENUM('male', 'female', 'intersex');--> statement-breakpoint
CREATE TYPE "public"."patient_coverage_type" AS ENUM('particular', 'convenio');--> statement-breakpoint
CREATE TYPE "public"."patient_gender_identity" AS ENUM('cisgender_man', 'cisgender_woman', 'transgender_man', 'transgender_woman', 'non_binary', 'other', 'not_disclosed');--> statement-breakpoint
CREATE TYPE "public"."patient_marital_status" AS ENUM('single', 'married', 'common_law_marriage', 'divorced', 'widowed', 'separated', 'not_informed');--> statement-breakpoint
CREATE TABLE "patients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(180) NOT NULL,
	"social_name" varchar(180),
	"cpf" varchar(11) NOT NULL,
	"birth_date" date NOT NULL,
	"biological_sex" "patient_biological_sex" NOT NULL,
	"gender_identity" "patient_gender_identity",
	"gender_identity_other" varchar(100),
	"marital_status" "patient_marital_status",
	"is_incapable" boolean DEFAULT false NOT NULL,
	"phone" varchar(30) NOT NULL,
	"email" varchar(254),
	"emergency_contact_name" varchar(180),
	"emergency_contact_phone" varchar(30),
	"zip_code" varchar(8),
	"street" varchar(200),
	"street_number" varchar(20),
	"neighborhood" varchar(120),
	"city" varchar(120),
	"state" varchar(2),
	"coverage_type" "patient_coverage_type" DEFAULT 'particular' NOT NULL,
	"insurance_name" varchar(150),
	"insurance_card_number" varchar(80),
	"insurance_plan" varchar(100),
	"occupation" varchar(120),
	"workplace" varchar(180),
	"administrative_notes" varchar(500),
	"is_active" boolean DEFAULT true NOT NULL,
	"spouse_name" varchar(180),
	"spouse_cpf" varchar(11),
	"spouse_birth_date" date,
	"spouse_phone" varchar(30),
	"legal_guardian_name" varchar(180),
	"legal_guardian_relationship" varchar(80),
	"legal_guardian_cpf" varchar(11),
	"legal_guardian_birth_date" date,
	"legal_guardian_phone" varchar(30),
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "departments" DROP CONSTRAINT "departments_name_unique";--> statement-breakpoint
DROP INDEX "audit_logs_created_at_idx";--> statement-breakpoint
DROP INDEX "audit_logs_action_created_at_idx";--> statement-breakpoint
DROP INDEX "mail_outbox_status_scheduled_for_idx";--> statement-breakpoint
DROP INDEX "mail_outbox_status_locked_at_idx";--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patients_cpf_idx" ON "patients" USING btree ("cpf");--> statement-breakpoint
CREATE INDEX "patients_full_name_trgm_idx" ON "patients" USING gin ("full_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_social_name_trgm_idx" ON "patients" USING gin ("social_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_active_created_at_idx" ON "patients" USING btree ("is_active","created_at");--> statement-breakpoint
CREATE INDEX "patients_created_at_idx" ON "patients" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_id_idx" ON "audit_logs" USING btree ("created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "departments_name_lower_uidx" ON "departments" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "mail_outbox_pending_scheduled_idx" ON "mail_outbox" USING btree ("scheduled_for","created_at") WHERE "mail_outbox"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "mail_outbox_processing_locked_at_idx" ON "mail_outbox" USING btree ("locked_at") WHERE "mail_outbox"."status" = 'processing';--> statement-breakpoint
CREATE INDEX "mail_outbox_finished_updated_at_idx" ON "mail_outbox" USING btree ("updated_at") WHERE "mail_outbox"."status" IN ('sent', 'dead');--> statement-breakpoint
CREATE INDEX "user_denied_permissions_permission_id_idx" ON "user_denied_permissions" USING btree ("permission_id");