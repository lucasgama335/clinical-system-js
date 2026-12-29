ALTER TABLE "dental_followups" ADD COLUMN "budget_id" uuid;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD COLUMN "budget_item_id" uuid;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_budget_id_patient_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."patient_budgets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_budget_item_id_patient_budget_items_id_fk" FOREIGN KEY ("budget_item_id") REFERENCES "public"."patient_budget_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dental_followups_budget_id_idx" ON "dental_followups" USING btree ("budget_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dental_followups_budget_item_uidx" ON "dental_followups" USING btree ("budget_item_id") WHERE "dental_followups"."budget_item_id" IS NOT NULL;