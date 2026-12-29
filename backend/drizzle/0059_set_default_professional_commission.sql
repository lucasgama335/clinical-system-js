ALTER TABLE "professional_commission_rules" ALTER COLUMN "default_percentage_bps" SET DEFAULT 7000;
--> statement-breakpoint
INSERT INTO "professional_commission_rules" ("professional_id", "default_percentage_bps", "commission_base")
SELECT "id", 7000, 'net'
FROM "users"
WHERE NOT EXISTS (
    SELECT 1 FROM "professional_commission_rules" pcr WHERE pcr."professional_id" = "users"."id"
)
ON CONFLICT ("professional_id") DO NOTHING;
