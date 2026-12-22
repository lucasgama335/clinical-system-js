ALTER TABLE "whatsapp_outbox" ALTER COLUMN "recipient_type" SET DATA TYPE varchar(50);--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ALTER COLUMN "recipient_type" SET DEFAULT 'patient';