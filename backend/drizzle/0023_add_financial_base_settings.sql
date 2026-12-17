CREATE TYPE "public"."clinical_service_category" AS ENUM('consultation', 'exam', 'procedure');--> statement-breakpoint
CREATE TYPE "public"."commission_base" AS ENUM('net', 'gross');--> statement-breakpoint
CREATE TYPE "public"."financial_pricing_mode" AS ENUM('cash', 'installment');--> statement-breakpoint
CREATE TABLE "clinical_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(180) NOT NULL,
	"category" "clinical_service_category" NOT NULL,
	"department_id" uuid,
	"default_duration_minutes" integer,
	"cash_price_cents" integer NOT NULL,
	"installment_price_cents" integer NOT NULL,
	"default_material_cost_cents" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" varchar(500),
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_services_cash_price_non_neg_chk" CHECK ("clinical_services"."cash_price_cents" >= 0),
	CONSTRAINT "clinical_services_inst_price_non_neg_chk" CHECK ("clinical_services"."installment_price_cents" >= 0),
	CONSTRAINT "clinical_services_material_cost_non_neg_chk" CHECK ("clinical_services"."default_material_cost_cents" >= 0),
	CONSTRAINT "clinical_services_duration_range_chk" CHECK ("clinical_services"."default_duration_minutes" IS NULL OR ("clinical_services"."default_duration_minutes" >= 5 AND "clinical_services"."default_duration_minutes" <= 720))
);
--> statement-breakpoint
CREATE TABLE "payment_method_fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_method_id" uuid NOT NULL,
	"installments" integer NOT NULL,
	"fee_bps" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_method_fees_inst_range_chk" CHECK ("payment_method_fees"."installments" >= 1 AND "payment_method_fees"."installments" <= 24),
	CONSTRAINT "payment_method_fees_bps_range_chk" CHECK ("payment_method_fees"."fee_bps" >= 0 AND "payment_method_fees"."fee_bps" <= 10000)
);
--> statement-breakpoint
CREATE TABLE "payment_methods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"pricing_mode" "financial_pricing_mode" NOT NULL,
	"supports_installments" boolean DEFAULT false NOT NULL,
	"max_installments" integer DEFAULT 1 NOT NULL,
	"default_fee_bps" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_methods_max_inst_range_chk" CHECK ("payment_methods"."max_installments" >= 1 AND "payment_methods"."max_installments" <= 24),
	CONSTRAINT "payment_methods_default_fee_bps_range_chk" CHECK ("payment_methods"."default_fee_bps" >= 0 AND "payment_methods"."default_fee_bps" <= 10000)
);
--> statement-breakpoint
CREATE TABLE "professional_commission_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"professional_id" uuid NOT NULL,
	"default_percentage_bps" integer NOT NULL,
	"commission_base" "commission_base" DEFAULT 'net' NOT NULL,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prof_comm_rules_pct_bps_range_chk" CHECK ("professional_commission_rules"."default_percentage_bps" >= 0 AND "professional_commission_rules"."default_percentage_bps" <= 10000)
);
--> statement-breakpoint
CREATE TABLE "professional_service_commissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"professional_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"percentage_bps" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prof_service_comm_pct_bps_range_chk" CHECK ("professional_service_commissions"."percentage_bps" >= 0 AND "professional_service_commissions"."percentage_bps" <= 10000)
);
--> statement-breakpoint
ALTER TABLE "clinical_services" ADD CONSTRAINT "clinical_services_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_services" ADD CONSTRAINT "clinical_services_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_services" ADD CONSTRAINT "clinical_services_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_fees" ADD CONSTRAINT "payment_method_fees_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_commission_rules" ADD CONSTRAINT "professional_commission_rules_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_commission_rules" ADD CONSTRAINT "professional_commission_rules_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_service_commissions" ADD CONSTRAINT "professional_service_commissions_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_service_commissions" ADD CONSTRAINT "professional_service_commissions_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clinical_services_name_lower_uidx" ON "clinical_services" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "clinical_services_name_trgm_idx" ON "clinical_services" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "clinical_services_category_active_idx" ON "clinical_services" USING btree ("category","is_active");--> statement-breakpoint
CREATE INDEX "clinical_services_department_id_idx" ON "clinical_services" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_method_fees_method_inst_uidx" ON "payment_method_fees" USING btree ("payment_method_id","installments");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_methods_name_lower_uidx" ON "payment_methods" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "payment_methods_active_idx" ON "payment_methods" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "prof_comm_rules_professional_uidx" ON "professional_commission_rules" USING btree ("professional_id");--> statement-breakpoint
CREATE UNIQUE INDEX "prof_service_comm_prof_service_uidx" ON "professional_service_commissions" USING btree ("professional_id","service_id");--> statement-breakpoint
CREATE INDEX "prof_service_comm_service_id_idx" ON "professional_service_commissions" USING btree ("service_id");