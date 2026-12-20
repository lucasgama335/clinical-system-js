CREATE TYPE "public"."upload_purpose" AS ENUM('user_avatar', 'patient_avatar');--> statement-breakpoint
CREATE TYPE "public"."upload_status" AS ENUM('pending', 'ready', 'claimed', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."upload_storage_driver" AS ENUM('local', 's3');--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" "upload_purpose" NOT NULL,
	"status" "upload_status" DEFAULT 'pending' NOT NULL,
	"storage_driver" "upload_storage_driver" NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" varchar(64),
	"uploaded_by_id" uuid,
	"owner_entity_type" varchar(50),
	"owner_entity_id" uuid,
	"expires_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "uploads_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "uploads_size_bytes_positive_check" CHECK ("uploads"."size_bytes" > 0),
	CONSTRAINT "uploads_owner_pair_check" CHECK (("uploads"."owner_entity_type" IS NULL) = ("uploads"."owner_entity_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "uploads_status_expires_at_idx" ON "uploads" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "uploads_owner_entity_idx" ON "uploads" USING btree ("owner_entity_type","owner_entity_id");--> statement-breakpoint
CREATE INDEX "uploads_uploaded_by_id_idx" ON "uploads" USING btree ("uploaded_by_id");