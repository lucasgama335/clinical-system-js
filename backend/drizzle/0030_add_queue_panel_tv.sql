CREATE TYPE "public"."queue_ticket_priority" AS ENUM('normal', 'priority', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."queue_ticket_status" AS ENUM('waiting', 'called', 'in_service', 'completed', 'no_show', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."service_location_kind" AS ENUM('office', 'counter', 'exam_room', 'triage', 'procedure_room');--> statement-breakpoint
CREATE TYPE "public"."tv_patient_display_mode" AS ENUM('ticket_only', 'initials', 'first_name_initial', 'full_name');--> statement-breakpoint
CREATE TYPE "public"."tv_theme" AS ENUM('light', 'dark');--> statement-breakpoint
CREATE TABLE "queue_call_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"clinic_date" date NOT NULL,
	"ticket_code" varchar(20) NOT NULL,
	"location_id" uuid,
	"location_name" varchar(100) NOT NULL,
	"called_by_id" uuid,
	"call_number" integer NOT NULL,
	"called_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "queue_daily_counters" (
	"clinic_date" date NOT NULL,
	"prefix" varchar(10) NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "queue_daily_counters_pk" PRIMARY KEY("clinic_date","prefix")
);
--> statement-breakpoint
CREATE TABLE "queue_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_date" date NOT NULL,
	"prefix" varchar(10) NOT NULL,
	"sequence_number" integer NOT NULL,
	"ticket_code" varchar(20) NOT NULL,
	"priority" "queue_ticket_priority" DEFAULT 'normal' NOT NULL,
	"status" "queue_ticket_status" DEFAULT 'waiting' NOT NULL,
	"appointment_id" uuid,
	"patient_id" uuid,
	"patient_name_snapshot" varchar(180),
	"professional_id" uuid,
	"professional_name_snapshot" varchar(200),
	"department_id" uuid,
	"department_name_snapshot" varchar(100),
	"location_id" uuid,
	"location_name_snapshot" varchar(100),
	"call_count" integer DEFAULT 0 NOT NULL,
	"called_at" timestamp with time zone,
	"last_called_at" timestamp with time zone,
	"in_service_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"last_called_by_id" uuid,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"code" varchar(30),
	"kind" "service_location_kind" DEFAULT 'office' NOT NULL,
	"department_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tv_display_departments" (
	"tv_display_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	CONSTRAINT "tv_display_departments_pk" PRIMARY KEY("tv_display_id","department_id")
);
--> statement-breakpoint
CREATE TABLE "tv_display_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tv_display_id" uuid NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"label" varchar(100),
	"ip_address" "inet",
	"user_agent" text,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"paired_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tv_display_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tv_display_locations" (
	"tv_display_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	CONSTRAINT "tv_display_locations_pk" PRIMARY KEY("tv_display_id","location_id")
);
--> statement-breakpoint
CREATE TABLE "tv_displays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" varchar(300),
	"patient_display_mode" "tv_patient_display_mode" DEFAULT 'ticket_only' NOT NULL,
	"show_professional_name" boolean DEFAULT false NOT NULL,
	"show_upcoming_queue" boolean DEFAULT true NOT NULL,
	"sound_enabled" boolean DEFAULT true NOT NULL,
	"tts_enabled" boolean DEFAULT false NOT NULL,
	"theme" "tv_theme" DEFAULT 'dark' NOT NULL,
	"footer_message" varchar(240),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "queue_call_events" ADD CONSTRAINT "queue_call_events_ticket_id_queue_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."queue_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_call_events" ADD CONSTRAINT "queue_call_events_location_id_service_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."service_locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_call_events" ADD CONSTRAINT "queue_call_events_called_by_id_users_id_fk" FOREIGN KEY ("called_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_location_id_service_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."service_locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_last_called_by_id_users_id_fk" FOREIGN KEY ("last_called_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_locations" ADD CONSTRAINT "service_locations_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_locations" ADD CONSTRAINT "service_locations_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_locations" ADD CONSTRAINT "service_locations_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_departments" ADD CONSTRAINT "tv_display_departments_tv_display_id_tv_displays_id_fk" FOREIGN KEY ("tv_display_id") REFERENCES "public"."tv_displays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_departments" ADD CONSTRAINT "tv_display_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_devices" ADD CONSTRAINT "tv_display_devices_tv_display_id_tv_displays_id_fk" FOREIGN KEY ("tv_display_id") REFERENCES "public"."tv_displays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_devices" ADD CONSTRAINT "tv_display_devices_paired_by_id_users_id_fk" FOREIGN KEY ("paired_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_locations" ADD CONSTRAINT "tv_display_locations_tv_display_id_tv_displays_id_fk" FOREIGN KEY ("tv_display_id") REFERENCES "public"."tv_displays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_display_locations" ADD CONSTRAINT "tv_display_locations_location_id_service_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."service_locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_displays" ADD CONSTRAINT "tv_displays_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_displays" ADD CONSTRAINT "tv_displays_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "queue_call_events_ticket_idx" ON "queue_call_events" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "queue_call_events_day_called_idx" ON "queue_call_events" USING btree ("clinic_date","called_at");--> statement-breakpoint
CREATE UNIQUE INDEX "queue_tickets_day_prefix_seq_uidx" ON "queue_tickets" USING btree ("clinic_date","prefix","sequence_number");--> statement-breakpoint
CREATE UNIQUE INDEX "queue_tickets_day_code_uidx" ON "queue_tickets" USING btree ("clinic_date","ticket_code");--> statement-breakpoint
CREATE UNIQUE INDEX "queue_tickets_active_appointment_uidx" ON "queue_tickets" USING btree ("appointment_id") WHERE "queue_tickets"."appointment_id" IS NOT NULL AND "queue_tickets"."status" IN ('waiting','called','in_service');--> statement-breakpoint
CREATE INDEX "queue_tickets_day_status_priority_idx" ON "queue_tickets" USING btree ("clinic_date","status","priority","created_at");--> statement-breakpoint
CREATE INDEX "queue_tickets_day_last_called_idx" ON "queue_tickets" USING btree ("clinic_date","last_called_at");--> statement-breakpoint
CREATE INDEX "queue_tickets_appointment_idx" ON "queue_tickets" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "queue_tickets_location_idx" ON "queue_tickets" USING btree ("location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_locations_code_lower_uidx" ON "service_locations" USING btree (lower("code")) WHERE "service_locations"."code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "service_locations_department_idx" ON "service_locations" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "service_locations_active_order_idx" ON "service_locations" USING btree ("is_active","display_order","name");--> statement-breakpoint
CREATE INDEX "tv_display_departments_department_idx" ON "tv_display_departments" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "tv_display_devices_display_idx" ON "tv_display_devices" USING btree ("tv_display_id");--> statement-breakpoint
CREATE INDEX "tv_display_devices_revoked_idx" ON "tv_display_devices" USING btree ("revoked_at");--> statement-breakpoint
CREATE INDEX "tv_display_locations_location_idx" ON "tv_display_locations" USING btree ("location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tv_displays_name_lower_uidx" ON "tv_displays" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "tv_displays_active_idx" ON "tv_displays" USING btree ("is_active","name");