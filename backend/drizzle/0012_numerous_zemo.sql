ALTER TYPE "public"."appointment_status" ADD VALUE 'waiting_room' BEFORE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."appointment_status" ADD VALUE 'waitlist';