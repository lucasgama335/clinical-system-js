CREATE TYPE "public"."document_signature_method" AS ENUM('autentique', 'upload');--> statement-breakpoint
CREATE TYPE "public"."document_signature_signer_role" AS ENUM('patient', 'guardian', 'professional');--> statement-breakpoint
CREATE TYPE "public"."document_signature_signer_status" AS ENUM('pending', 'viewed', 'signed', 'rejected', 'failed');--> statement-breakpoint
CREATE TYPE "public"."document_signature_status" AS ENUM('creating', 'pending', 'partially_signed', 'signed', 'rejected', 'expired', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."document_signature_target_type" AS ENUM('clinical_evolution', 'patient_document');--> statement-breakpoint
ALTER TYPE "public"."upload_purpose" ADD VALUE 'document_signature_file';--> statement-breakpoint
CREATE TABLE "document_signature_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"target_type" "document_signature_target_type" NOT NULL,
	"clinical_evolution_id" uuid,
	"patient_document_id" uuid,
	"document_type" varchar(40) NOT NULL,
	"method" "document_signature_method" NOT NULL,
	"status" "document_signature_status" DEFAULT 'creating' NOT NULL,
	"title" varchar(255) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"autentique_document_id" varchar(255),
	"autentique_sandbox" boolean DEFAULT false NOT NULL,
	"original_pdf_upload_id" uuid,
	"signed_file_upload_id" uuid,
	"certificate_file_upload_id" uuid,
	"signed_at" timestamp with time zone,
	"last_error" varchar(1000),
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_signature_requests_target_check" CHECK (("document_signature_requests"."target_type" = 'clinical_evolution' AND "document_signature_requests"."clinical_evolution_id" IS NOT NULL AND "document_signature_requests"."patient_document_id" IS NULL) OR ("document_signature_requests"."target_type" = 'patient_document' AND "document_signature_requests"."patient_document_id" IS NOT NULL AND "document_signature_requests"."clinical_evolution_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "document_signature_signers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"role" "document_signature_signer_role" NOT NULL,
	"name" varchar(200) NOT NULL,
	"phone" varchar(30),
	"phone_last4" varchar(4),
	"professional_user_id" uuid,
	"autentique_signature_public_id" varchar(255),
	"signature_url" varchar(1000),
	"status" "document_signature_signer_status" DEFAULT 'pending' NOT NULL,
	"sent_at" timestamp with time zone,
	"viewed_at" timestamp with time zone,
	"signed_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"rejection_reason" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_signature_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" varchar(255) NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"autentique_document_id" varchar(255),
	"request_id" uuid,
	"payload" jsonb,
	"processed_at" timestamp with time zone,
	"processing_error" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_clinical_evolution_id_patient_clinical_evolutions_id_fk" FOREIGN KEY ("clinical_evolution_id") REFERENCES "public"."patient_clinical_evolutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_patient_document_id_patient_documents_id_fk" FOREIGN KEY ("patient_document_id") REFERENCES "public"."patient_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_original_pdf_upload_id_uploads_id_fk" FOREIGN KEY ("original_pdf_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_signed_file_upload_id_uploads_id_fk" FOREIGN KEY ("signed_file_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_certificate_file_upload_id_uploads_id_fk" FOREIGN KEY ("certificate_file_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_signers" ADD CONSTRAINT "document_signature_signers_request_id_document_signature_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."document_signature_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_signers" ADD CONSTRAINT "document_signature_signers_professional_user_id_users_id_fk" FOREIGN KEY ("professional_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signature_webhook_events" ADD CONSTRAINT "document_signature_webhook_events_request_id_document_signature_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."document_signature_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_signature_requests_patient_created_idx" ON "document_signature_requests" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "document_signature_requests_document_idx" ON "document_signature_requests" USING btree ("patient_document_id");--> statement-breakpoint
CREATE INDEX "document_signature_requests_evolution_idx" ON "document_signature_requests" USING btree ("clinical_evolution_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_requests_autentique_document_uidx" ON "document_signature_requests" USING btree ("autentique_document_id") WHERE "document_signature_requests"."autentique_document_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_requests_active_document_uidx" ON "document_signature_requests" USING btree ("patient_document_id") WHERE "document_signature_requests"."patient_document_id" IS NOT NULL AND "document_signature_requests"."status" IN ('creating', 'pending', 'partially_signed');--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_requests_active_evolution_uidx" ON "document_signature_requests" USING btree ("clinical_evolution_id") WHERE "document_signature_requests"."clinical_evolution_id" IS NOT NULL AND "document_signature_requests"."status" IN ('creating', 'pending', 'partially_signed');--> statement-breakpoint
CREATE INDEX "document_signature_signers_request_idx" ON "document_signature_signers" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_signers_autentique_public_uidx" ON "document_signature_signers" USING btree ("autentique_signature_public_id") WHERE "document_signature_signers"."autentique_signature_public_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_webhook_events_event_uidx" ON "document_signature_webhook_events" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "document_signature_webhook_events_document_idx" ON "document_signature_webhook_events" USING btree ("autentique_document_id");