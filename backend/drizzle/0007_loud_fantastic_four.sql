CREATE TYPE "public"."patient_consultation_type" AS ENUM('consultation', 'follow_up', 'urgent', 'procedure', 'telemedicine');--> statement-breakpoint
CREATE TABLE "patient_clinical_evolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"author_id" uuid,
	"author_name" varchar(200),
	"department_id" uuid,
	"department_name" varchar(100),
	"consultation_type" "patient_consultation_type" DEFAULT 'consultation' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"chief_complaint" varchar(200),
	"subjective" text NOT NULL,
	"objective" text,
	"assessment" text NOT NULL,
	"plan" text NOT NULL,
	"diagnoses" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"vital_signs" jsonb DEFAULT 'null'::jsonb,
	"updated_by_id" uuid,
	"updated_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ADD CONSTRAINT "patient_clinical_evolutions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ADD CONSTRAINT "patient_clinical_evolutions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ADD CONSTRAINT "patient_clinical_evolutions_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ADD CONSTRAINT "patient_clinical_evolutions_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_clinical_evolutions_patient_occurred_id_idx" ON "patient_clinical_evolutions" USING btree ("patient_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_clinical_evolutions_patient_author_occurred_id_idx" ON "patient_clinical_evolutions" USING btree ("patient_id","author_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_clinical_evolutions_patient_dept_occurred_id_idx" ON "patient_clinical_evolutions" USING btree ("patient_id","department_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_clinical_evolutions_author_id_idx" ON "patient_clinical_evolutions" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "patient_clinical_evolutions_department_id_idx" ON "patient_clinical_evolutions" USING btree ("department_id");