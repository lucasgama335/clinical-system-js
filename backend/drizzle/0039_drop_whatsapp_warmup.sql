ALTER TABLE "whatsapp_sessions" DROP COLUMN "warmup_profile";--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" DROP COLUMN "warmup_started_at";--> statement-breakpoint
DROP TYPE "public"."whatsapp_warmup_profile";