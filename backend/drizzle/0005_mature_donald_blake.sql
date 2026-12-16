CREATE TYPE "public"."patient_alcohol_use" AS ENUM('none', 'occasional', 'regular', 'heavy', 'not_informed');--> statement-breakpoint
CREATE TYPE "public"."patient_blood_type" AS ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."patient_physical_activity" AS ENUM('sedentary', 'light', 'moderate', 'active', 'not_informed');--> statement-breakpoint
CREATE TYPE "public"."patient_smoking_status" AS ENUM('never', 'former', 'current', 'not_informed');--> statement-breakpoint
CREATE TABLE "patient_clinical_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"blood_type" "patient_blood_type",
	"has_known_allergies" boolean,
	"allergies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"clinical_alerts" varchar(500),
	"chronic_conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"continuous_medications" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"past_surgeries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"family_history" varchar(1000),
	"smoking_status" "patient_smoking_status",
	"alcohol_use" "patient_alcohol_use",
	"physical_activity" "patient_physical_activity",
	"general_clinical_notes" varchar(2000),
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_clinical_profiles" ADD CONSTRAINT "patient_clinical_profiles_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clinical_profiles" ADD CONSTRAINT "patient_clinical_profiles_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_clinical_profiles_patient_id_uidx" ON "patient_clinical_profiles" USING btree ("patient_id");