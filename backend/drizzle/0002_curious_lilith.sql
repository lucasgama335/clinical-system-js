DROP INDEX "patients_created_at_idx";--> statement-breakpoint
CREATE INDEX "patients_cpf_trgm_idx" ON "patients" USING gin ("cpf" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_phone_trgm_idx" ON "patients" USING gin ("phone" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_email_trgm_idx" ON "patients" USING gin ("email" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_insurance_name_trgm_idx" ON "patients" USING gin ("insurance_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "patients_created_at_id_idx" ON "patients" USING btree ("created_at","id");