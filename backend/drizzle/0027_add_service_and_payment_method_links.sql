CREATE TABLE "clinical_service_departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clinical_service_professionals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_method_departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_method_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_method_professionals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_method_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clinical_service_departments" ADD CONSTRAINT "clinical_service_departments_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_service_departments" ADD CONSTRAINT "clinical_service_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_service_professionals" ADD CONSTRAINT "clinical_service_professionals_service_id_clinical_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."clinical_services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_service_professionals" ADD CONSTRAINT "clinical_service_professionals_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_departments" ADD CONSTRAINT "payment_method_departments_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_departments" ADD CONSTRAINT "payment_method_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_professionals" ADD CONSTRAINT "payment_method_professionals_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_method_professionals" ADD CONSTRAINT "payment_method_professionals_professional_id_users_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clinical_service_depts_svc_dept_uidx" ON "clinical_service_departments" USING btree ("service_id","department_id");--> statement-breakpoint
CREATE INDEX "clinical_service_depts_dept_id_idx" ON "clinical_service_departments" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clinical_service_profs_svc_prof_uidx" ON "clinical_service_professionals" USING btree ("service_id","professional_id");--> statement-breakpoint
CREATE INDEX "clinical_service_profs_prof_id_idx" ON "clinical_service_professionals" USING btree ("professional_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_method_depts_method_dept_uidx" ON "payment_method_departments" USING btree ("payment_method_id","department_id");--> statement-breakpoint
CREATE INDEX "payment_method_depts_dept_id_idx" ON "payment_method_departments" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_method_profs_method_prof_uidx" ON "payment_method_professionals" USING btree ("payment_method_id","professional_id");--> statement-breakpoint
CREATE INDEX "payment_method_profs_prof_id_idx" ON "payment_method_professionals" USING btree ("professional_id");
--> statement-breakpoint
INSERT INTO "clinical_service_departments" ("service_id", "department_id")
SELECT "id", "department_id" FROM "clinical_services"
WHERE "department_id" IS NOT NULL
ON CONFLICT ("service_id", "department_id") DO NOTHING;