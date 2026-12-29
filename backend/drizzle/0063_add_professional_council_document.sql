ALTER TYPE "public"."upload_purpose" ADD VALUE 'professional_council_document';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "professional_council_document_upload_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_professional_council_document_upload_id_uploads_id_fk" FOREIGN KEY ("professional_council_document_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_professional_council_document_upload_id_unique" UNIQUE("professional_council_document_upload_id");