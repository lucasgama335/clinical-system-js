CREATE TYPE "public"."patient_file_kind" AS ENUM('image', 'pdf', 'docx');--> statement-breakpoint
ALTER TYPE "public"."upload_purpose" ADD VALUE 'patient_file';--> statement-breakpoint
CREATE TABLE "patient_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"upload_id" uuid NOT NULL,
	"title" varchar(200),
	"description" varchar(1000),
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"kind" "patient_file_kind" NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_by_id" uuid,
	"uploaded_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_files_size_bytes_check" CHECK ("patient_files"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "patient_files" ADD CONSTRAINT "patient_files_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_files" ADD CONSTRAINT "patient_files_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_files" ADD CONSTRAINT "patient_files_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_files_upload_id_uidx" ON "patient_files" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "patient_files_patient_created_id_idx" ON "patient_files" USING btree ("patient_id","created_at","id");--> statement-breakpoint
CREATE INDEX "patient_files_patient_kind_created_id_idx" ON "patient_files" USING btree ("patient_id","kind","created_at","id");--> statement-breakpoint
CREATE INDEX "patient_files_uploaded_by_id_idx" ON "patient_files" USING btree ("uploaded_by_id");