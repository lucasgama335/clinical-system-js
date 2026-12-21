ALTER TABLE "whatsapp_automation_rules" DROP CONSTRAINT "whatsapp_automation_rules_offset_chk";--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_last_review_request_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "whatsapp_automation_rules" ADD COLUMN "is_system" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ADD COLUMN "google_review_url" varchar(500);--> statement-breakpoint
ALTER TABLE "whatsapp_automation_rules" ADD CONSTRAINT "whatsapp_automation_rules_offset_chk" CHECK ("whatsapp_automation_rules"."offset_minutes" >= 0);