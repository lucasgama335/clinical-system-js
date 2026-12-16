CREATE TYPE "public"."patient_timeline_category" AS ENUM('registration', 'appointment', 'clinical', 'document', 'financial');--> statement-breakpoint
CREATE TYPE "public"."patient_timeline_visibility" AS ENUM('administrative', 'clinical');--> statement-breakpoint
CREATE TABLE "patient_timeline_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"actor_id" uuid,
	"category" "patient_timeline_category" NOT NULL,
	"visibility" "patient_timeline_visibility" DEFAULT 'administrative' NOT NULL,
	"action" varchar(100) NOT NULL,
	"title" varchar(180) NOT NULL,
	"summary" varchar(500),
	"entity_type" varchar(60) NOT NULL,
	"entity_id" uuid,
	"metadata" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_timeline_events" ADD CONSTRAINT "patient_timeline_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_timeline_events" ADD CONSTRAINT "patient_timeline_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_timeline_events_patient_occurred_id_idx" ON "patient_timeline_events" USING btree ("patient_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_timeline_events_patient_vis_occurred_id_idx" ON "patient_timeline_events" USING btree ("patient_id","visibility","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_timeline_events_patient_cat_occurred_id_idx" ON "patient_timeline_events" USING btree ("patient_id","category","occurred_at","id");--> statement-breakpoint
CREATE INDEX "patient_timeline_events_entity_idx" ON "patient_timeline_events" USING btree ("entity_type","entity_id");