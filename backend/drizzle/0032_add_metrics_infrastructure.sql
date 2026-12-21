-- Métricas: precisão financeira por departamento, atividade de pacientes e índices analíticos
ALTER TABLE "financial_order_items" ADD COLUMN IF NOT EXISTS "department_id" uuid;--> statement-breakpoint

ALTER TABLE "financial_order_items" ADD COLUMN IF NOT EXISTS "department_name" varchar(100);--> statement-breakpoint

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'financial_order_items_department_id_departments_id_fk'
    ) THEN
        ALTER TABLE "financial_order_items"
            ADD CONSTRAINT "financial_order_items_department_id_departments_id_fk"
            FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
    END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "financial_order_items_dept_order_idx"
    ON "financial_order_items" USING btree ("department_id", "order_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "financial_order_items_prof_order_idx"
    ON "financial_order_items" USING btree ("professional_id", "order_id");--> statement-breakpoint


CREATE INDEX IF NOT EXISTS "financial_orders_active_occurred_status_idx"
    ON "financial_orders" USING btree ("occurred_at", "status", "id")
    WHERE "status" <> 'cancelled';--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "prof_payouts_paid_at_prof_idx"
    ON "professional_payouts" USING btree ("paid_at", "professional_id")
    WHERE "status" = 'paid';--> statement-breakpoint


CREATE INDEX IF NOT EXISTS "appointments_starts_at_status_prof_idx"
    ON "appointments" USING btree ("starts_at", "status", "professional_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "appointments_starts_at_status_dept_idx"
    ON "appointments" USING btree ("starts_at", "status", "department_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "appointments_patient_future_active_idx"
    ON "appointments" USING btree ("patient_id", "starts_at")
    WHERE "status" IN ('scheduled', 'rescheduled', 'confirmed');--> statement-breakpoint


ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "last_activity_at" timestamp with time zone;--> statement-breakpoint

ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "last_activity_type" varchar(40);--> statement-breakpoint

ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "last_completed_appointment_at" timestamp with time zone;--> statement-breakpoint

ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "last_department_id" uuid;--> statement-breakpoint

ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "last_professional_id" uuid;--> statement-breakpoint

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'patients_last_department_id_departments_id_fk'
    ) THEN
        ALTER TABLE "patients"
            ADD CONSTRAINT "patients_last_department_id_departments_id_fk"
            FOREIGN KEY ("last_department_id") REFERENCES "public"."departments"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'patients_last_professional_id_users_id_fk'
    ) THEN
        ALTER TABLE "patients"
            ADD CONSTRAINT "patients_last_professional_id_users_id_fk"
            FOREIGN KEY ("last_professional_id") REFERENCES "public"."users"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
    END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "patients_effective_activity_id_idx"
    ON "patients" USING btree (COALESCE("last_activity_at", "created_at"), "id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "patients_last_dept_activity_idx"
    ON "patients" USING btree ("last_department_id", "last_activity_at");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "patients_last_prof_activity_idx"
    ON "patients" USING btree ("last_professional_id", "last_activity_at");--> statement-breakpoint


-- Backfill determinístico de departamento nos itens financeiros (sem duplicação)
WITH resolved_items AS (
    SELECT
        foi.id,
        COALESCE(
            a.department_id,
            cs.department_id,
            CASE
                WHEN (SELECT COUNT(*) FROM "clinical_service_departments" csd WHERE csd.service_id = foi.service_id) = 1
                THEN (SELECT csd.department_id FROM "clinical_service_departments" csd WHERE csd.service_id = foi.service_id LIMIT 1)
                ELSE NULL
            END,
            CASE
                WHEN (SELECT COUNT(*) FROM "user_departments" ud WHERE ud.user_id = foi.professional_id) = 1
                THEN (SELECT ud.department_id FROM "user_departments" ud WHERE ud.user_id = foi.professional_id LIMIT 1)
                ELSE NULL
            END
        ) AS department_id
    FROM "financial_order_items" foi
    INNER JOIN "financial_orders" fo ON fo.id = foi.order_id
    LEFT JOIN "appointments" a ON a.id = fo.appointment_id
    LEFT JOIN "clinical_services" cs ON cs.id = foi.service_id
)
UPDATE "financial_order_items" foi
SET
    department_id = resolved_items.department_id,
    department_name = d.name
FROM resolved_items
LEFT JOIN "departments" d ON d.id = resolved_items.department_id
WHERE foi.id = resolved_items.id
  AND (
      foi.department_id IS DISTINCT FROM resolved_items.department_id
      OR foi.department_name IS DISTINCT FROM d.name
  );--> statement-breakpoint


-- Backfill de última atividade real dos pacientes
WITH activity_events AS (
    SELECT
        a.patient_id,
        'appointment'::varchar(40) AS activity_type,
        COALESCE(a.completed_at, a.in_progress_at, a.waiting_room_at, a.starts_at) AS occurred_at,
        a.department_id,
        a.professional_id,
        a.completed_at
    FROM "appointments" a
    WHERE a.patient_id IS NOT NULL
      AND a.status::text IN ('waiting_room', 'in_progress', 'completed')
    UNION ALL
    SELECT
        e.patient_id,
        'clinical_evolution'::varchar(40),
        e.occurred_at,
        e.department_id,
        e.author_id,
        NULL::timestamp with time zone
    FROM "patient_clinical_evolutions" e
    UNION ALL
    SELECT
        doc.patient_id,
        'document'::varchar(40),
        doc.issued_at,
        doc.department_id,
        doc.professional_id,
        NULL::timestamp with time zone
    FROM "patient_documents" doc
    UNION ALL
    SELECT
        o.patient_id,
        'odontogram'::varchar(40),
        o.recorded_at,
        NULL::uuid,
        o.created_by_id,
        NULL::timestamp with time zone
    FROM "patient_odontograms" o
    UNION ALL
    SELECT
        ant.patient_id,
        'anthropometry'::varchar(40),
        ant.recorded_at,
        NULL::uuid,
        ant.created_by_id,
        NULL::timestamp with time zone
    FROM "patient_anthropometric_assessments" ant
    UNION ALL
    SELECT
        fo.patient_id,
        'financial_order'::varchar(40),
        fo.occurred_at,
        NULL::uuid,
        NULL::uuid,
        NULL::timestamp with time zone
    FROM "financial_orders" fo
    WHERE fo.patient_id IS NOT NULL
      AND fo.status <> 'cancelled'
),
latest_activity AS (
    SELECT DISTINCT ON (patient_id)
        patient_id,
        occurred_at,
        activity_type,
        department_id,
        professional_id
    FROM activity_events
    WHERE patient_id IS NOT NULL
    ORDER BY patient_id, occurred_at DESC,
        CASE activity_type
            WHEN 'appointment' THEN 0
            WHEN 'clinical_evolution' THEN 1
            WHEN 'document' THEN 2
            WHEN 'odontogram' THEN 3
            WHEN 'anthropometry' THEN 4
            ELSE 5
        END
),
completed_appointments AS (
    SELECT patient_id, MAX(completed_at) AS last_completed_appointment_at
    FROM activity_events
    WHERE activity_type = 'appointment' AND completed_at IS NOT NULL
    GROUP BY patient_id
)
UPDATE "patients" p
SET
    last_activity_at = latest_activity.occurred_at,
    last_activity_type = latest_activity.activity_type,
    last_completed_appointment_at = completed_appointments.last_completed_appointment_at,
    last_department_id = latest_activity.department_id,
    last_professional_id = latest_activity.professional_id
FROM latest_activity
LEFT JOIN completed_appointments ON completed_appointments.patient_id = latest_activity.patient_id
WHERE p.id = latest_activity.patient_id;
