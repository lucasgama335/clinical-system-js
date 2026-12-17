CREATE TABLE "patient_anthropometric_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"title" varchar(200) DEFAULT 'Avaliação Antropométrica' NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"measurements" jsonb NOT NULL,
	"notes" varchar(2000),
	"created_by_id" uuid,
	"created_by_name" varchar(200),
	"updated_by_id" uuid,
	"updated_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_anthropometric_assessments" ADD CONSTRAINT "patient_anthropometric_assessments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_anthropometric_assessments" ADD CONSTRAINT "patient_anthropometric_assessments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_anthropometric_assessments" ADD CONSTRAINT "patient_anthropometric_assessments_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_anthropometric_patient_recorded_id_idx" ON "patient_anthropometric_assessments" USING btree ("patient_id","recorded_at","id");--> statement-breakpoint
CREATE INDEX "patient_anthropometric_created_by_id_idx" ON "patient_anthropometric_assessments" USING btree ("created_by_id");