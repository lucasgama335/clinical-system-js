ALTER TABLE "whatsapp_sessions" DROP CONSTRAINT "whatsapp_sessions_delays_chk";--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ALTER COLUMN "min_delay_seconds" SET DEFAULT 5;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ALTER COLUMN "max_delay_seconds" SET DEFAULT 10;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ADD CONSTRAINT "whatsapp_sessions_delays_chk" CHECK ("whatsapp_sessions"."min_delay_seconds" >= 5 AND "whatsapp_sessions"."max_delay_seconds" > "whatsapp_sessions"."min_delay_seconds");--> statement-breakpoint
UPDATE "whatsapp_sessions" SET "min_delay_seconds" = 5, "max_delay_seconds" = 10 WHERE "min_delay_seconds" = 45 AND "max_delay_seconds" = 120;