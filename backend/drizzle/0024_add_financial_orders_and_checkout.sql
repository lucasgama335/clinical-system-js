CREATE TYPE "public"."financial_billing_type" AS ENUM('private', 'insurance');--> statement-breakpoint
CREATE TYPE "public"."financial_order_status" AS ENUM('pending', 'partial', 'paid', 'cancelled');--> statement-breakpoint
CREATE TABLE "appointment_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"service_id" uuid,
	"service_name" varchar(180) NOT NULL,
	"category" "clinical_service_category" NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200),
	"quantity" integer DEFAULT 1 NOT NULL,
	"cash_price_cents" integer NOT NULL,
	"installment_price_cents" integer NOT NULL,
	"material_cost_cents" integer DEFAULT 0 NOT NULL,
	"material_cost_notes" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_services_qty_pos_chk" CHECK ("appointment_services"."quantity" >= 1),
	CONSTRAINT "appointment_services_cash_non_neg_chk" CHECK ("appointment_services"."cash_price_cents" >= 0),
	CONSTRAINT "appointment_services_inst_non_neg_chk" CHECK ("appointment_services"."installment_price_cents" >= 0),
	CONSTRAINT "appointment_services_mat_non_neg_chk" CHECK ("appointment_services"."material_cost_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "financial_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"service_id" uuid,
	"service_name" varchar(180) NOT NULL,
	"category" "clinical_service_category" NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200) NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"allocated_discount_cents" integer DEFAULT 0 NOT NULL,
	"gross_amount_cents" integer NOT NULL,
	"allocated_fee_cents" integer DEFAULT 0 NOT NULL,
	"net_amount_cents" integer DEFAULT 0 NOT NULL,
	"material_cost_cents" integer DEFAULT 0 NOT NULL,
	"material_cost_notes" varchar(200),
	"commission_base" "commission_base" NOT NULL,
	"commission_base_amount_cents" integer DEFAULT 0 NOT NULL,
	"professional_percentage_bps" integer NOT NULL,
	"professional_amount_cents" integer DEFAULT 0 NOT NULL,
	"clinic_amount_cents" integer DEFAULT 0 NOT NULL,
	"payout_id" uuid,
	CONSTRAINT "fin_order_items_qty_pos_chk" CHECK ("financial_order_items"."quantity" >= 1),
	CONSTRAINT "fin_order_items_unit_non_neg_chk" CHECK ("financial_order_items"."unit_price_cents" >= 0),
	CONSTRAINT "fin_order_items_disc_non_neg_chk" CHECK ("financial_order_items"."allocated_discount_cents" >= 0),
	CONSTRAINT "fin_order_items_gross_non_neg_chk" CHECK ("financial_order_items"."gross_amount_cents" >= 0),
	CONSTRAINT "fin_order_items_fee_non_neg_chk" CHECK ("financial_order_items"."allocated_fee_cents" >= 0),
	CONSTRAINT "fin_order_items_mat_non_neg_chk" CHECK ("financial_order_items"."material_cost_cents" >= 0),
	CONSTRAINT "fin_order_items_comm_base_non_neg_chk" CHECK ("financial_order_items"."commission_base_amount_cents" >= 0),
	CONSTRAINT "fin_order_items_prof_pct_range_chk" CHECK ("financial_order_items"."professional_percentage_bps" >= 0 AND "financial_order_items"."professional_percentage_bps" <= 10000),
	CONSTRAINT "fin_order_items_prof_amt_non_neg_chk" CHECK ("financial_order_items"."professional_amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "financial_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid,
	"patient_name" varchar(180) NOT NULL,
	"appointment_id" uuid,
	"billing_type" "financial_billing_type" DEFAULT 'private' NOT NULL,
	"pricing_mode" "financial_pricing_mode" DEFAULT 'cash' NOT NULL,
	"status" "financial_order_status" DEFAULT 'pending' NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"gross_total_cents" integer NOT NULL,
	"total_paid_cents" integer DEFAULT 0 NOT NULL,
	"total_fee_cents" integer DEFAULT 0 NOT NULL,
	"total_material_cost_cents" integer DEFAULT 0 NOT NULL,
	"net_total_cents" integer DEFAULT 0 NOT NULL,
	"notes" varchar(500),
	"occurred_at" timestamp with time zone NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_orders_subtotal_non_neg_chk" CHECK ("financial_orders"."subtotal_cents" >= 0),
	CONSTRAINT "financial_orders_discount_non_neg_chk" CHECK ("financial_orders"."discount_cents" >= 0),
	CONSTRAINT "financial_orders_gross_non_neg_chk" CHECK ("financial_orders"."gross_total_cents" >= 0),
	CONSTRAINT "financial_orders_paid_non_neg_chk" CHECK ("financial_orders"."total_paid_cents" >= 0),
	CONSTRAINT "financial_orders_fee_non_neg_chk" CHECK ("financial_orders"."total_fee_cents" >= 0),
	CONSTRAINT "financial_orders_mat_non_neg_chk" CHECK ("financial_orders"."total_material_cost_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "financial_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"payment_method_id" uuid,
	"payment_method_name" varchar(100) NOT NULL,
	"installments" integer DEFAULT 1 NOT NULL,
	"gross_amount_cents" integer NOT NULL,
	"fee_bps" integer NOT NULL,
	"fee_cents" integer NOT NULL,
	"net_amount_cents" integer NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fin_payments_inst_range_chk" CHECK ("financial_payments"."installments" >= 1 AND "financial_payments"."installments" <= 24),
	CONSTRAINT "fin_payments_gross_pos_chk" CHECK ("financial_payments"."gross_amount_cents" > 0),
	CONSTRAINT "fin_payments_fee_bps_range_chk" CHECK ("financial_payments"."fee_bps" >= 0 AND "financial_payments"."fee_bps" <= 10000),
	CONSTRAINT "fin_payments_fee_non_neg_chk" CHECK ("financial_payments"."fee_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_order_items" ADD CONSTRAINT "financial_order_items_order_id_financial_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."financial_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_order_items" ADD CONSTRAINT "financial_order_items_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_order_items" ADD CONSTRAINT "financial_order_items_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_orders" ADD CONSTRAINT "financial_orders_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_orders" ADD CONSTRAINT "financial_orders_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_orders" ADD CONSTRAINT "financial_orders_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_orders" ADD CONSTRAINT "financial_orders_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_order_id_financial_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."financial_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_payments" ADD CONSTRAINT "financial_payments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_services_appointment_id_idx" ON "appointment_services" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "financial_order_items_order_id_idx" ON "financial_order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "financial_order_items_prof_payout_idx" ON "financial_order_items" USING btree ("professional_id","payout_id");--> statement-breakpoint
CREATE UNIQUE INDEX "financial_orders_active_appointment_uidx" ON "financial_orders" USING btree ("appointment_id") WHERE "financial_orders"."appointment_id" IS NOT NULL AND "financial_orders"."status" <> 'cancelled';--> statement-breakpoint
CREATE INDEX "financial_orders_occurred_at_idx" ON "financial_orders" USING btree ("occurred_at","id");--> statement-breakpoint
CREATE INDEX "financial_orders_status_occurred_at_idx" ON "financial_orders" USING btree ("status","occurred_at");--> statement-breakpoint
CREATE INDEX "financial_orders_patient_id_idx" ON "financial_orders" USING btree ("patient_id","occurred_at");--> statement-breakpoint
CREATE INDEX "financial_orders_patient_name_trgm_idx" ON "financial_orders" USING gin ("patient_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "financial_payments_order_id_idx" ON "financial_payments" USING btree ("order_id");