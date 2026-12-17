DROP INDEX "patient_odontograms_patient_id_uidx";--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD COLUMN "title" varchar(200) DEFAULT 'Odontograma' NOT NULL;--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD COLUMN "recorded_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD COLUMN "created_by_id" uuid;--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD COLUMN "created_by_name" varchar(200);--> statement-breakpoint
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_odontograms_patient_recorded_id_idx" ON "patient_odontograms" USING btree ("patient_id","recorded_at","id");--> statement-breakpoint
CREATE INDEX "patient_odontograms_created_by_id_idx" ON "patient_odontograms" USING btree ("created_by_id");