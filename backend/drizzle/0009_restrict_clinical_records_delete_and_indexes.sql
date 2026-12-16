ALTER TABLE "patient_clinical_evolutions" DROP CONSTRAINT "patient_clinical_evolutions_patient_id_patients_id_fk";
--> statement-breakpoint
ALTER TABLE "patient_clinical_profiles" DROP CONSTRAINT "patient_clinical_profiles_patient_id_patients_id_fk";
--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ADD CONSTRAINT "patient_clinical_evolutions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clinical_profiles" ADD CONSTRAINT "patient_clinical_profiles_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patients_coverage_created_id_idx" ON "patients" USING btree ("coverage_type","created_at","id");--> statement-breakpoint
CREATE INDEX "patients_created_by_id_idx" ON "patients" USING btree ("created_by_id");--> statement-breakpoint
CREATE INDEX "patients_updated_by_id_idx" ON "patients" USING btree ("updated_by_id");