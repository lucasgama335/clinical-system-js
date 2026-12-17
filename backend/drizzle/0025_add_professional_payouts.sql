CREATE TYPE "public"."professional_payout_status" AS ENUM('paid', 'cancelled');--> statement-breakpoint
CREATE TABLE "professional_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"professional_id" uuid NOT NULL,
	"professional_name" varchar(200) NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"items_count" integer NOT NULL,
	"gross_total_cents" integer NOT NULL,
	"fee_total_cents" integer NOT NULL,
	"material_cost_total_cents" integer NOT NULL,
	"net_total_cents" integer NOT NULL,
	"professional_total_cents" integer NOT NULL,
	"clinic_total_cents" integer NOT NULL,
	"status" "professional_payout_status" DEFAULT 'paid' NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" varchar(500),
	"items_snapshot" jsonb NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_id" uuid,
	"cancellation_reason" varchar(300),
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prof_payouts_period_chk" CHECK ("professional_payouts"."period_end" >= "professional_payouts"."period_start"),
	CONSTRAINT "prof_payouts_items_pos_chk" CHECK ("professional_payouts"."items_count" >= 1),
	CONSTRAINT "prof_payouts_gross_non_neg_chk" CHECK ("professional_payouts"."gross_total_cents" >= 0),
	CONSTRAINT "prof_payouts_fee_non_neg_chk" CHECK ("professional_payouts"."fee_total_cents" >= 0),
	CONSTRAINT "prof_payouts_mat_non_neg_chk" CHECK ("professional_payouts"."material_cost_total_cents" >= 0),
	CONSTRAINT "prof_payouts_prof_non_neg_chk" CHECK ("professional_payouts"."professional_total_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "professional_payouts" ADD CONSTRAINT "professional_payouts_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_payouts" ADD CONSTRAINT "professional_payouts_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_payouts" ADD CONSTRAINT "professional_payouts_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prof_payouts_prof_created_idx" ON "professional_payouts" USING btree ("professional_id","created_at");--> statement-breakpoint
CREATE INDEX "prof_payouts_status_created_idx" ON "professional_payouts" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "financial_order_items" ADD CONSTRAINT "financial_order_items_payout_id_professional_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."professional_payouts"("id") ON DELETE set null ON UPDATE no action;