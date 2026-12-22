ALTER TABLE "dental_followups" ADD COLUMN "sent_date" date;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD COLUMN "delivery_due_date" date;--> statement-breakpoint
CREATE INDEX "dental_followups_stage_due_date_idx" ON "dental_followups" USING btree ("stage","delivery_due_date");