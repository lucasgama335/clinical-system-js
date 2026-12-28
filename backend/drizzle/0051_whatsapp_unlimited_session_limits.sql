ALTER TABLE "whatsapp_sessions" ALTER COLUMN "daily_limit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ALTER COLUMN "daily_recommendation_limit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ALTER COLUMN "daily_recall_limit" DROP NOT NULL;