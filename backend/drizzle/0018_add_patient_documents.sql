CREATE TYPE "public"."patient_document_type" AS ENUM('medical_certificate', 'prescription', 'attendance_declaration', 'companion_declaration');--> statement-breakpoint
CREATE TABLE "patient_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"type" "patient_document_type" NOT NULL,
	"title" varchar(200) NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200) NOT NULL,
	"professional_council" varchar(80),
	"department_id" uuid,
	"department_name" varchar(100),
	"payload" jsonb NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_documents_patient_issued_id_idx" ON "patient_documents" USING btree ("patient_id","issued_at","id");--> statement-breakpoint
CREATE INDEX "patient_documents_patient_type_issued_id_idx" ON "patient_documents" USING btree ("patient_id","type","issued_at","id");--> statement-breakpoint
CREATE INDEX "patient_documents_professional_id_idx" ON "patient_documents" USING btree ("professional_id");