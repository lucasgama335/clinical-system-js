CREATE TYPE "public"."financial_expense_origin" AS ENUM('one_off', 'recurring');--> statement-breakpoint
CREATE TYPE "public"."financial_expense_status" AS ENUM('pending', 'partial', 'paid', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."financial_partner_kind" AS ENUM('client', 'supplier', 'both');--> statement-breakpoint
CREATE TYPE "public"."financial_person_type" AS ENUM('individual', 'company');--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" varchar(300),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"payment_method_id" uuid,
	"payment_method_name" varchar(100),
	"notes" varchar(300),
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_payments_amount_pos_chk" CHECK ("expense_payments"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "financial_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"description" varchar(200) NOT NULL,
	"supplier_id" uuid,
	"category_id" uuid NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200),
	"department_id" uuid,
	"department_name" varchar(100),
	"amount_cents" integer NOT NULL,
	"paid_total_cents" integer DEFAULT 0 NOT NULL,
	"status" "financial_expense_status" DEFAULT 'pending' NOT NULL,
	"origin" "financial_expense_origin" DEFAULT 'one_off' NOT NULL,
	"due_date" date NOT NULL,
	"competence_date" date,
	"recurring_expense_id" uuid,
	"notes" varchar(500),
	"cancelled_at" timestamp with time zone,
	"cancelled_by_id" uuid,
	"cancellation_reason" varchar(300),
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_expenses_amount_pos_chk" CHECK ("financial_expenses"."amount_cents" > 0),
	CONSTRAINT "financial_expenses_paid_range_chk" CHECK ("financial_expenses"."paid_total_cents" >= 0 AND "financial_expenses"."paid_total_cents" <= "financial_expenses"."amount_cents")
);
--> statement-breakpoint
CREATE TABLE "financial_partners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "financial_partner_kind" DEFAULT 'supplier' NOT NULL,
	"person_type" "financial_person_type" DEFAULT 'company' NOT NULL,
	"name" varchar(180) NOT NULL,
	"document" varchar(20),
	"email" varchar(254),
	"phone" varchar(30),
	"notes" varchar(500),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"description" varchar(200) NOT NULL,
	"supplier_id" uuid,
	"category_id" uuid NOT NULL,
	"professional_id" uuid,
	"professional_name" varchar(200),
	"department_id" uuid,
	"department_name" varchar(100),
	"amount_cents" integer NOT NULL,
	"day_of_month" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" varchar(500),
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_expenses_amount_pos_chk" CHECK ("recurring_expenses"."amount_cents" > 0),
	CONSTRAINT "recurring_expenses_day_range_chk" CHECK ("recurring_expenses"."day_of_month" >= 1 AND "recurring_expenses"."day_of_month" <= 31),
	CONSTRAINT "recurring_expenses_period_chk" CHECK ("recurring_expenses"."end_date" IS NULL OR "recurring_expenses"."end_date" >= "recurring_expenses"."start_date")
);
--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_expense_id_financial_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."financial_expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_payments" ADD CONSTRAINT "expense_payments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_supplier_id_financial_partners_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."financial_partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_recurring_expense_id_recurring_expenses_id_fk" FOREIGN KEY ("recurring_expense_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_expenses" ADD CONSTRAINT "financial_expenses_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_partners" ADD CONSTRAINT "financial_partners_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_partners" ADD CONSTRAINT "financial_partners_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_supplier_id_financial_partners_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."financial_partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_categories_name_lower_uidx" ON "expense_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "expense_categories_active_idx" ON "expense_categories" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "expense_payments_expense_id_idx" ON "expense_payments" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expense_payments_paid_at_idx" ON "expense_payments" USING btree ("paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "financial_expenses_recurring_competence_uidx" ON "financial_expenses" USING btree ("recurring_expense_id","competence_date") WHERE "financial_expenses"."recurring_expense_id" IS NOT NULL AND "financial_expenses"."competence_date" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "financial_expenses_status_due_date_idx" ON "financial_expenses" USING btree ("status","due_date");--> statement-breakpoint
CREATE INDEX "financial_expenses_due_date_id_idx" ON "financial_expenses" USING btree ("due_date","id");--> statement-breakpoint
CREATE INDEX "financial_expenses_supplier_id_idx" ON "financial_expenses" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "financial_expenses_category_id_idx" ON "financial_expenses" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "financial_expenses_professional_id_idx" ON "financial_expenses" USING btree ("professional_id");--> statement-breakpoint
CREATE INDEX "financial_expenses_department_id_idx" ON "financial_expenses" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "financial_expenses_recurring_id_idx" ON "financial_expenses" USING btree ("recurring_expense_id");--> statement-breakpoint
CREATE INDEX "financial_expenses_description_trgm_idx" ON "financial_expenses" USING gin ("description" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "financial_partners_document_uidx" ON "financial_partners" USING btree ("document") WHERE "financial_partners"."document" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "financial_partners_name_trgm_idx" ON "financial_partners" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "financial_partners_kind_active_idx" ON "financial_partners" USING btree ("kind","is_active");--> statement-breakpoint
CREATE INDEX "recurring_expenses_active_period_idx" ON "recurring_expenses" USING btree ("is_active","start_date","end_date");--> statement-breakpoint
CREATE INDEX "recurring_expenses_supplier_id_idx" ON "recurring_expenses" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "recurring_expenses_category_id_idx" ON "recurring_expenses" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "recurring_expenses_professional_id_idx" ON "recurring_expenses" USING btree ("professional_id");--> statement-breakpoint
CREATE INDEX "recurring_expenses_department_id_idx" ON "recurring_expenses" USING btree ("department_id");