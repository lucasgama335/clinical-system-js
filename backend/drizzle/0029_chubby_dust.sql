ALTER TABLE "users" ADD COLUMN "avatar_upload_id" uuid;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "avatar_upload_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_upload_id_uploads_id_fk" FOREIGN KEY ("avatar_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_avatar_upload_id_uploads_id_fk" FOREIGN KEY ("avatar_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_upload_id_unique" UNIQUE("avatar_upload_id");--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_avatar_upload_id_unique" UNIQUE("avatar_upload_id");