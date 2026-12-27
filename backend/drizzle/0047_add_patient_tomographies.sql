CREATE TYPE "public"."patient_tomography_import_status" AS ENUM('pending_upload', 'queued', 'processing', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "patient_tomographies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"study_instance_uid" varchar(64) NOT NULL,
	"description" varchar(255),
	"modality" varchar(16),
	"study_date" date,
	"body_part_examined" varchar(64),
	"dicom_patient_name" varchar(255),
	"dicom_patient_id" varchar(64),
	"has_patient_data_mismatch" boolean DEFAULT false NOT NULL,
	"series_count" integer DEFAULT 0 NOT NULL,
	"instance_count" integer DEFAULT 0 NOT NULL,
	"total_size_bytes" bigint DEFAULT 0 NOT NULL,
	"uploaded_by_id" uuid,
	"uploaded_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_tomographies_counts_check" CHECK ("patient_tomographies"."series_count" >= 0 AND "patient_tomographies"."instance_count" >= 0 AND "patient_tomographies"."total_size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "patient_tomography_import_artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"storage_driver" "upload_storage_driver" NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_tomography_import_artifacts_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "patient_tomography_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"status" "patient_tomography_import_status" DEFAULT 'pending_upload' NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"archive_storage_driver" "upload_storage_driver",
	"archive_storage_key" varchar(512),
	"archive_size_bytes" bigint,
	"requested_by_id" uuid,
	"error_code" varchar(80),
	"error_message" varchar(500),
	"result_summary" jsonb,
	"expires_at" timestamp with time zone,
	"processing_started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_tomography_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"sop_instance_uid" varchar(64) NOT NULL,
	"instance_number" integer,
	"image_position_patient" jsonb,
	"storage_driver" "upload_storage_driver" NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_tomography_instances_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "patient_tomography_instances_size_bytes_check" CHECK ("patient_tomography_instances"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "patient_tomography_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tomography_id" uuid NOT NULL,
	"series_instance_uid" varchar(64) NOT NULL,
	"description" varchar(255),
	"protocol_name" varchar(255),
	"modality" varchar(16),
	"series_number" integer,
	"body_part_examined" varchar(64),
	"slice_thickness" double precision,
	"rows" integer,
	"columns" integer,
	"instance_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_tomography_series_instance_count_check" CHECK ("patient_tomography_series"."instance_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "patient_tomographies" ADD CONSTRAINT "patient_tomographies_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomographies" ADD CONSTRAINT "patient_tomographies_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomography_import_artifacts" ADD CONSTRAINT "patient_tomography_import_artifacts_import_id_patient_tomography_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."patient_tomography_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomography_imports" ADD CONSTRAINT "patient_tomography_imports_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomography_imports" ADD CONSTRAINT "patient_tomography_imports_requested_by_id_users_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomography_instances" ADD CONSTRAINT "patient_tomography_instances_series_id_patient_tomography_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."patient_tomography_series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_tomography_series" ADD CONSTRAINT "patient_tomography_series_tomography_id_patient_tomographies_id_fk" FOREIGN KEY ("tomography_id") REFERENCES "public"."patient_tomographies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_tomographies_patient_study_uidx" ON "patient_tomographies" USING btree ("patient_id","study_instance_uid");--> statement-breakpoint
CREATE INDEX "patient_tomographies_patient_study_date_id_idx" ON "patient_tomographies" USING btree ("patient_id","study_date","created_at","id");--> statement-breakpoint
CREATE INDEX "patient_tomographies_uploaded_by_id_idx" ON "patient_tomographies" USING btree ("uploaded_by_id");--> statement-breakpoint
CREATE INDEX "patient_tomography_import_artifacts_import_idx" ON "patient_tomography_import_artifacts" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "patient_tomography_imports_patient_created_idx" ON "patient_tomography_imports" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "patient_tomography_imports_status_created_idx" ON "patient_tomography_imports" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_tomography_instances_series_sop_uidx" ON "patient_tomography_instances" USING btree ("series_id","sop_instance_uid");--> statement-breakpoint
CREATE INDEX "patient_tomography_instances_series_number_idx" ON "patient_tomography_instances" USING btree ("series_id","instance_number","id");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_tomography_series_tomography_uid_uidx" ON "patient_tomography_series" USING btree ("tomography_id","series_instance_uid");--> statement-breakpoint
CREATE INDEX "patient_tomography_series_tomography_number_idx" ON "patient_tomography_series" USING btree ("tomography_id","series_number","id");