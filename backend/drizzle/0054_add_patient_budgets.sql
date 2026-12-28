CREATE TYPE "public"."patient_budget_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."document_signature_target_type" ADD VALUE 'budget_contract';--> statement-breakpoint
ALTER TYPE "public"."upload_purpose" ADD VALUE 'budget_contract_file';--> statement-breakpoint
CREATE TABLE "patient_budget_contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"content" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"allow_patient_signature" boolean DEFAULT false NOT NULL,
	"allow_professional_signature" boolean DEFAULT false NOT NULL,
	"pdf_upload_id" uuid,
	"generated_by_id" uuid,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_budget_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"service_id" uuid,
	"service_name" varchar(180) NOT NULL,
	"category" "clinical_service_category" NOT NULL,
	"service_type" "clinical_service_type",
	"professional_id" uuid,
	"professional_name" varchar(200) NOT NULL,
	"single_value_for_regions" boolean DEFAULT true NOT NULL,
	"total_price_cents" integer NOT NULL,
	"regions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_budget_items_sort_non_neg_chk" CHECK ("patient_budget_items"."sort_order" >= 0),
	CONSTRAINT "patient_budget_items_total_non_neg_chk" CHECK ("patient_budget_items"."total_price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "patient_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"description" varchar(200) NOT NULL,
	"issue_date" date NOT NULL,
	"due_date" date,
	"notes" varchar(1000),
	"status" "patient_budget_status" DEFAULT 'pending' NOT NULL,
	"responsible_professional_id" uuid,
	"responsible_professional_name" varchar(200) NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer NOT NULL,
	"rejection_reason" varchar(500),
	"rejected_at" timestamp with time zone,
	"rejected_by_id" uuid,
	"approved_at" timestamp with time zone,
	"approved_by_id" uuid,
	"source_budget_id" uuid,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_budgets_subtotal_non_neg_chk" CHECK ("patient_budgets"."subtotal_cents" >= 0),
	CONSTRAINT "patient_budgets_discount_non_neg_chk" CHECK ("patient_budgets"."discount_cents" >= 0),
	CONSTRAINT "patient_budgets_discount_lte_subtotal_chk" CHECK ("patient_budgets"."discount_cents" <= "patient_budgets"."subtotal_cents"),
	CONSTRAINT "patient_budgets_total_non_neg_chk" CHECK ("patient_budgets"."total_cents" >= 0),
	CONSTRAINT "patient_budgets_total_matches_chk" CHECK ("patient_budgets"."total_cents" = "patient_budgets"."subtotal_cents" - "patient_budgets"."discount_cents")
);
--> statement-breakpoint
ALTER TABLE "document_signature_requests" DROP CONSTRAINT "document_signature_requests_target_check";--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD COLUMN "budget_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "financial_orders" ADD COLUMN "budget_id" uuid;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "rg" varchar(20);--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_budget_id_patient_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."patient_budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_pdf_upload_id_uploads_id_fk" FOREIGN KEY ("pdf_upload_id") REFERENCES "public"."uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_generated_by_id_users_id_fk" FOREIGN KEY ("generated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_contracts" ADD CONSTRAINT "patient_budget_contracts_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_items" ADD CONSTRAINT "patient_budget_items_budget_id_patient_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."patient_budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_items" ADD CONSTRAINT "patient_budget_items_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budget_items" ADD CONSTRAINT "patient_budget_items_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_responsible_professional_id_users_id_fk" FOREIGN KEY ("responsible_professional_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_rejected_by_id_users_id_fk" FOREIGN KEY ("rejected_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_budgets" ADD CONSTRAINT "patient_budgets_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_budget_contracts_budget_uidx" ON "patient_budget_contracts" USING btree ("budget_id");--> statement-breakpoint
CREATE INDEX "patient_budget_contracts_patient_idx" ON "patient_budget_contracts" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "patient_budget_contracts_pdf_upload_idx" ON "patient_budget_contracts" USING btree ("pdf_upload_id");--> statement-breakpoint
CREATE INDEX "patient_budget_items_budget_idx" ON "patient_budget_items" USING btree ("budget_id","sort_order");--> statement-breakpoint
CREATE INDEX "patient_budget_items_professional_idx" ON "patient_budget_items" USING btree ("professional_id");--> statement-breakpoint
CREATE INDEX "patient_budget_items_service_idx" ON "patient_budget_items" USING btree ("service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_budgets_patient_number_uidx" ON "patient_budgets" USING btree ("patient_id","number");--> statement-breakpoint
CREATE INDEX "patient_budgets_patient_issue_idx" ON "patient_budgets" USING btree ("patient_id","issue_date","id");--> statement-breakpoint
CREATE INDEX "patient_budgets_responsible_idx" ON "patient_budgets" USING btree ("responsible_professional_id");--> statement-breakpoint
CREATE INDEX "patient_budgets_created_by_idx" ON "patient_budgets" USING btree ("created_by_id");--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_budget_contract_id_patient_budget_contracts_id_fk" FOREIGN KEY ("budget_contract_id") REFERENCES "public"."patient_budget_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_signature_requests_budget_contract_idx" ON "document_signature_requests" USING btree ("budget_contract_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_signature_requests_active_budget_contract_uidx" ON "document_signature_requests" USING btree ("budget_contract_id") WHERE "document_signature_requests"."budget_contract_id" IS NOT NULL AND "document_signature_requests"."status" IN ('creating', 'pending', 'partially_signed');--> statement-breakpoint
CREATE UNIQUE INDEX "financial_orders_budget_uidx" ON "financial_orders" USING btree ("budget_id") WHERE "financial_orders"."budget_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "financial_orders_budget_id_idx" ON "financial_orders" USING btree ("budget_id");--> statement-breakpoint
ALTER TABLE "document_signature_requests" ADD CONSTRAINT "document_signature_requests_target_check" CHECK (("document_signature_requests"."target_type"::text = 'clinical_evolution' AND "document_signature_requests"."clinical_evolution_id" IS NOT NULL AND "document_signature_requests"."patient_document_id" IS NULL AND "document_signature_requests"."budget_contract_id" IS NULL) OR ("document_signature_requests"."target_type"::text = 'patient_document' AND "document_signature_requests"."patient_document_id" IS NOT NULL AND "document_signature_requests"."clinical_evolution_id" IS NULL AND "document_signature_requests"."budget_contract_id" IS NULL) OR ("document_signature_requests"."target_type"::text = 'budget_contract' AND "document_signature_requests"."budget_contract_id" IS NOT NULL AND "document_signature_requests"."clinical_evolution_id" IS NULL AND "document_signature_requests"."patient_document_id" IS NULL));

--> statement-breakpoint
ALTER TABLE "financial_orders" ADD CONSTRAINT "financial_orders_budget_id_patient_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."patient_budgets"("id") ON DELETE set null ON UPDATE no action;
