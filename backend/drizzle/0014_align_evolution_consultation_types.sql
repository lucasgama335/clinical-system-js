ALTER TABLE "patient_clinical_evolutions" ALTER COLUMN "consultation_type" SET DATA TYPE text;--> statement-breakpoint
UPDATE "patient_clinical_evolutions" SET "consultation_type" = 'consultation' WHERE "consultation_type" NOT IN ('consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up');--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ALTER COLUMN "consultation_type" SET DEFAULT 'consultation'::text;--> statement-breakpoint
DROP TYPE "public"."patient_consultation_type";--> statement-breakpoint
CREATE TYPE "public"."patient_consultation_type" AS ENUM('consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up');--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ALTER COLUMN "consultation_type" SET DEFAULT 'consultation'::"public"."patient_consultation_type";--> statement-breakpoint
ALTER TABLE "patient_clinical_evolutions" ALTER COLUMN "consultation_type" SET DATA TYPE "public"."patient_consultation_type" USING "consultation_type"::"public"."patient_consultation_type";