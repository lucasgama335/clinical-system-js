CREATE TABLE "budget_contract_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"title" varchar(200) NOT NULL,
	"content" jsonb NOT NULL,
	"allow_patient_signature" boolean DEFAULT false NOT NULL,
	"allow_professional_signature" boolean DEFAULT false NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_by_id" uuid,
	"updated_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budget_contract_templates" ADD CONSTRAINT "budget_contract_templates_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_contract_templates" ADD CONSTRAINT "budget_contract_templates_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_contract_templates_name_lower_uidx" ON "budget_contract_templates" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "budget_contract_templates_default_uidx" ON "budget_contract_templates" USING btree ("is_default") WHERE "budget_contract_templates"."is_default" = true;--> statement-breakpoint
CREATE INDEX "budget_contract_templates_updated_at_idx" ON "budget_contract_templates" USING btree ("updated_at");