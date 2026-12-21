CREATE TYPE "public"."whatsapp_automation_trigger" AS ENUM('appointment_reminder_before', 'appointment_completed_after');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_campaign_status" AS ENUM('draft', 'running', 'paused', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_desired_state" AS ENUM('running', 'paused', 'logged_out');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_message_category" AS ENUM('alert', 'recommendation', 'recall');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_outbox_status" AS ENUM('pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_session_status" AS ENUM('disconnected', 'initializing', 'qr_ready', 'authenticated', 'ready', 'paused', 'error');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_warmup_profile" AS ENUM('manual_only', 'warmup_week2', 'warmup_week3', 'warmup_week4', 'mature');--> statement-breakpoint
CREATE TABLE "whatsapp_automation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"category" "whatsapp_message_category" NOT NULL,
	"trigger" "whatsapp_automation_trigger" NOT NULL,
	"offset_minutes" integer NOT NULL,
	"template_id" uuid NOT NULL,
	"department_ids" jsonb,
	"appointment_types" jsonb,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_automation_rules_offset_chk" CHECK ("whatsapp_automation_rules"."offset_minutes" >= 1)
);
--> statement-breakpoint
CREATE TABLE "whatsapp_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"category" "whatsapp_message_category" NOT NULL,
	"template_id" uuid NOT NULL,
	"filters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "whatsapp_campaign_status" DEFAULT 'draft' NOT NULL,
	"max_recipients" integer DEFAULT 100 NOT NULL,
	"total_targeted" integer DEFAULT 0 NOT NULL,
	"enqueued_count" integer DEFAULT 0 NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"delivered_count" integer DEFAULT 0 NOT NULL,
	"read_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_campaigns_max_recipients_chk" CHECK ("whatsapp_campaigns"."max_recipients" >= 1 AND "whatsapp_campaigns"."max_recipients" <= 300),
	CONSTRAINT "whatsapp_campaigns_category_chk" CHECK ("whatsapp_campaigns"."category" IN ('recommendation', 'recall'))
);
--> statement-breakpoint
CREATE TABLE "whatsapp_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid,
	"appointment_id" uuid,
	"campaign_id" uuid,
	"automation_rule_id" uuid,
	"template_id" uuid,
	"template_variant_index" smallint,
	"category" "whatsapp_message_category" NOT NULL,
	"priority" smallint DEFAULT 1 NOT NULL,
	"idempotency_key" varchar(160),
	"status" "whatsapp_outbox_status" DEFAULT 'pending' NOT NULL,
	"recipient_type" varchar(20) DEFAULT 'patient' NOT NULL,
	"recipient_phone_last4" varchar(4),
	"encrypted_payload" text,
	"wa_message_id" varchar(128),
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"scheduled_for" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"locked_by" varchar(120),
	"last_error" text,
	"skip_reason" varchar(60),
	"fallback_email_enqueued_at" timestamp with time zone,
	"fallback_email_reason" varchar(60),
	"created_by_id" uuid,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_key" varchar(40) DEFAULT 'default' NOT NULL,
	"status" "whatsapp_session_status" DEFAULT 'disconnected' NOT NULL,
	"desired_state" "whatsapp_desired_state" DEFAULT 'paused' NOT NULL,
	"qr_code" text,
	"qr_expires_at" timestamp with time zone,
	"connected_phone_last4" varchar(4),
	"warmup_profile" "whatsapp_warmup_profile" DEFAULT 'manual_only' NOT NULL,
	"warmup_started_at" timestamp with time zone,
	"daily_limit" integer DEFAULT 20 NOT NULL,
	"hourly_limit" integer DEFAULT 15 NOT NULL,
	"daily_recommendation_limit" integer DEFAULT 25 NOT NULL,
	"daily_recall_limit" integer DEFAULT 30 NOT NULL,
	"min_delay_seconds" integer DEFAULT 45 NOT NULL,
	"max_delay_seconds" integer DEFAULT 120 NOT NULL,
	"batch_pause_every_min" integer DEFAULT 8 NOT NULL,
	"batch_pause_every_max" integer DEFAULT 12 NOT NULL,
	"batch_pause_minutes_min" integer DEFAULT 8 NOT NULL,
	"batch_pause_minutes_max" integer DEFAULT 15 NOT NULL,
	"business_hours" jsonb DEFAULT '{"timezone":"America/Sao_Paulo","weekly":{"0":[],"1":[{"start":"08:00","end":"18:30"}],"2":[{"start":"08:00","end":"18:30"}],"3":[{"start":"08:00","end":"18:30"}],"4":[{"start":"08:00","end":"18:30"}],"5":[{"start":"08:00","end":"18:30"}],"6":[{"start":"08:00","end":"12:30"}]},"holidays":[]}'::jsonb NOT NULL,
	"footer_text" varchar(300),
	"clinic_display_name" varchar(120),
	"clinic_contact_phone" varchar(30),
	"passive_opt_out_enabled" boolean DEFAULT true NOT NULL,
	"paused_at" timestamp with time zone,
	"paused_reason" varchar(300),
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"last_heartbeat_at" timestamp with time zone,
	"last_ready_at" timestamp with time zone,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_sessions_daily_limit_chk" CHECK ("whatsapp_sessions"."daily_limit" >= 0 AND "whatsapp_sessions"."daily_limit" <= 100),
	CONSTRAINT "whatsapp_sessions_hourly_limit_chk" CHECK ("whatsapp_sessions"."hourly_limit" >= 0 AND "whatsapp_sessions"."hourly_limit" <= 30),
	CONSTRAINT "whatsapp_sessions_delays_chk" CHECK ("whatsapp_sessions"."min_delay_seconds" >= 20 AND "whatsapp_sessions"."max_delay_seconds" > "whatsapp_sessions"."min_delay_seconds"),
	CONSTRAINT "whatsapp_sessions_batch_every_chk" CHECK ("whatsapp_sessions"."batch_pause_every_min" >= 1 AND "whatsapp_sessions"."batch_pause_every_max" >= "whatsapp_sessions"."batch_pause_every_min"),
	CONSTRAINT "whatsapp_sessions_batch_minutes_chk" CHECK ("whatsapp_sessions"."batch_pause_minutes_min" >= 1 AND "whatsapp_sessions"."batch_pause_minutes_max" >= "whatsapp_sessions"."batch_pause_minutes_min")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(120) NOT NULL,
	"category" "whatsapp_message_category" NOT NULL,
	"variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"guardian_variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"email_subject" varchar(200),
	"email_html_body" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "hide_in_external_messages" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_opt_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_opt_in_by_id" uuid;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_opt_in_source" varchar(30);--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_consent_version" varchar(20);--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_opt_out_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_wid" varchar(64);--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_wid_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_invalid_number_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_last_recall_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_last_recommendation_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_consecutive_ignored_recalls" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_automation_rules" ADD CONSTRAINT "whatsapp_automation_rules_template_id_whatsapp_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."whatsapp_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_automation_rules" ADD CONSTRAINT "whatsapp_automation_rules_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_automation_rules" ADD CONSTRAINT "whatsapp_automation_rules_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_campaigns" ADD CONSTRAINT "whatsapp_campaigns_template_id_whatsapp_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."whatsapp_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_campaigns" ADD CONSTRAINT "whatsapp_campaigns_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_campaigns" ADD CONSTRAINT "whatsapp_campaigns_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_campaign_id_whatsapp_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."whatsapp_campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_automation_rule_id_whatsapp_automation_rules_id_fk" FOREIGN KEY ("automation_rule_id") REFERENCES "public"."whatsapp_automation_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_template_id_whatsapp_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."whatsapp_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_outbox" ADD CONSTRAINT "whatsapp_outbox_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ADD CONSTRAINT "whatsapp_sessions_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_automation_rules_active_trigger_idx" ON "whatsapp_automation_rules" USING btree ("trigger","category") WHERE "whatsapp_automation_rules"."is_active" = true;--> statement-breakpoint
CREATE INDEX "whatsapp_campaigns_status_idx" ON "whatsapp_campaigns" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_outbox_idempotency_key_uidx" ON "whatsapp_outbox" USING btree ("idempotency_key") WHERE "whatsapp_outbox"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_pending_priority_idx" ON "whatsapp_outbox" USING btree ("priority","scheduled_for","created_at") WHERE "whatsapp_outbox"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_processing_locked_idx" ON "whatsapp_outbox" USING btree ("locked_at") WHERE "whatsapp_outbox"."status" = 'processing';--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_wa_message_id_idx" ON "whatsapp_outbox" USING btree ("wa_message_id") WHERE "whatsapp_outbox"."wa_message_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_sent_at_idx" ON "whatsapp_outbox" USING btree ("sent_at","category") WHERE "whatsapp_outbox"."sent_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_patient_created_idx" ON "whatsapp_outbox" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_appointment_pending_idx" ON "whatsapp_outbox" USING btree ("appointment_id") WHERE "whatsapp_outbox"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_campaign_status_idx" ON "whatsapp_outbox" USING btree ("campaign_id","status");--> statement-breakpoint
CREATE INDEX "whatsapp_outbox_finished_updated_idx" ON "whatsapp_outbox" USING btree ("updated_at") WHERE "whatsapp_outbox"."status" IN ('sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped');--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_sessions_session_key_uidx" ON "whatsapp_sessions" USING btree ("session_key");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_templates_slug_uidx" ON "whatsapp_templates" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "whatsapp_templates_category_idx" ON "whatsapp_templates" USING btree ("category");--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_whatsapp_opt_in_by_id_users_id_fk" FOREIGN KEY ("whatsapp_opt_in_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patients_whatsapp_recall_eligible_idx" ON "patients" USING btree ("last_completed_appointment_at") WHERE "patients"."whatsapp_opt_in" = true AND "patients"."whatsapp_opt_out_at" IS NULL AND "patients"."whatsapp_invalid_number_at" IS NULL;