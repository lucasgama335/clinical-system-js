CREATE TABLE "patient_odontograms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"dentition_mode" varchar(20) DEFAULT 'permanent' NOT NULL,
	"teeth" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"general_notes" varchar(2000),
	"updated_by_id" uuid,
	"updated_by_name" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_odontograms_patient_id_uidx" ON "patient_odontograms" USING btree ("patient_id");