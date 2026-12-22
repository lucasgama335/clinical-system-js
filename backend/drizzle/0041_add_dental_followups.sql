CREATE TYPE "public"."dental_followup_history_action" AS ENUM('created', 'stage_changed', 'details_updated', 'appointment_linked', 'financial_order_linked');--> statement-breakpoint
CREATE TYPE "public"."dental_followup_stage" AS ENUM('pre_lab', 'sent', 'lab', 'scheduled', 'done');--> statement-breakpoint
CREATE TABLE "dental_followup_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"followup_id" uuid NOT NULL,
	"actor_id" uuid,
	"actor_name" varchar(200) NOT NULL,
	"action" "dental_followup_history_action" NOT NULL,
	"from_stage" "dental_followup_stage",
	"to_stage" "dental_followup_stage",
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dental_followup_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"followup_id" uuid NOT NULL,
	"author_id" uuid,
	"author_name" varchar(200) NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dental_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid,
	"patient_name" varchar(180) NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200) NOT NULL,
	"service_id" uuid,
	"service_name" varchar(180) NOT NULL,
	"description" text NOT NULL,
	"stage" "dental_followup_stage" DEFAULT 'pre_lab' NOT NULL,
	"label_id" uuid,
	"tooth_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"regions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"color" varchar(7),
	"laboratory_id" uuid,
	"laboratory_name" varchar(120),
	"lab_instructions" text,
	"appointment_id" uuid,
	"financial_order_id" uuid,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dental_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(60) NOT NULL,
	"color" varchar(7) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dental_laboratories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"whatsapp_phone" varchar(20) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dental_followup_history" ADD CONSTRAINT "dental_followup_history_followup_id_dental_followups_id_fk" FOREIGN KEY ("followup_id") REFERENCES "public"."dental_followups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followup_history" ADD CONSTRAINT "dental_followup_history_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followup_notes" ADD CONSTRAINT "dental_followup_notes_followup_id_dental_followups_id_fk" FOREIGN KEY ("followup_id") REFERENCES "public"."dental_followups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followup_notes" ADD CONSTRAINT "dental_followup_notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_label_id_dental_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."dental_labels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_laboratory_id_dental_laboratories_id_fk" FOREIGN KEY ("laboratory_id") REFERENCES "public"."dental_laboratories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_financial_order_id_financial_orders_id_fk" FOREIGN KEY ("financial_order_id") REFERENCES "public"."financial_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_followups" ADD CONSTRAINT "dental_followups_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_labels" ADD CONSTRAINT "dental_labels_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_labels" ADD CONSTRAINT "dental_labels_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_laboratories" ADD CONSTRAINT "dental_laboratories_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dental_laboratories" ADD CONSTRAINT "dental_laboratories_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dental_followup_history_followup_created_idx" ON "dental_followup_history" USING btree ("followup_id","created_at");--> statement-breakpoint
CREATE INDEX "dental_followup_notes_followup_created_idx" ON "dental_followup_notes" USING btree ("followup_id","created_at");--> statement-breakpoint
CREATE INDEX "dental_followups_stage_updated_idx" ON "dental_followups" USING btree ("stage","updated_at");--> statement-breakpoint
CREATE INDEX "dental_followups_patient_id_idx" ON "dental_followups" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "dental_followups_service_id_idx" ON "dental_followups" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "dental_followups_laboratory_id_idx" ON "dental_followups" USING btree ("laboratory_id");--> statement-breakpoint
CREATE INDEX "dental_followups_label_id_idx" ON "dental_followups" USING btree ("label_id");--> statement-breakpoint
CREATE INDEX "dental_followups_appointment_id_idx" ON "dental_followups" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "dental_followups_financial_order_id_idx" ON "dental_followups" USING btree ("financial_order_id");--> statement-breakpoint
CREATE INDEX "dental_followups_patient_name_trgm_idx" ON "dental_followups" USING gin ("patient_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dental_followups_service_name_trgm_idx" ON "dental_followups" USING gin ("service_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dental_followups_laboratory_name_trgm_idx" ON "dental_followups" USING gin ("laboratory_name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "dental_labels_name_lower_uidx" ON "dental_labels" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "dental_labels_active_idx" ON "dental_labels" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "dental_laboratories_name_lower_uidx" ON "dental_laboratories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "dental_laboratories_name_trgm_idx" ON "dental_laboratories" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "dental_laboratories_active_idx" ON "dental_laboratories" USING btree ("is_active");