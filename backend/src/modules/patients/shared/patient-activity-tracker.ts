import { DatabaseType, TransactionClient } from '@/database';
import type { IMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import { sql } from 'drizzle-orm';

export type PatientActivityType = 'appointment' | 'clinical_evolution' | 'document' | 'odontogram' | 'anthropometry' | 'tomography' | 'financial_order';

export interface PatientActivityTouchInput {
    patientId: string | null | undefined;
    activityType: PatientActivityType;
    occurredAt?: Date | null;
    departmentId?: string | null;
    professionalId?: string | null;
    completedAt?: Date | null;
}

export interface IPatientActivityTracker {
    touchActivity(input: PatientActivityTouchInput, db?: TransactionClient): Promise<void>;
    recalculate(patientId: string | null | undefined, db?: TransactionClient): Promise<void>;
}

export const noopPatientActivityTracker: IPatientActivityTracker = {
    async touchActivity(): Promise<void> {
        // No-op para testes unitários isolados
    },
    async recalculate(): Promise<void> {
        // No-op para testes unitários isolados
    },
};

export class PatientActivityTracker implements IPatientActivityTracker {
    constructor(
        private readonly db: DatabaseType,
        private readonly metricsInvalidator?: IMetricsVersionInvalidator,
    ) {}

    async touchActivity(input: PatientActivityTouchInput, tx?: TransactionClient): Promise<void> {
        if (!input.patientId) return;
        const executor = tx ?? this.db;
        const occurredAt = input.occurredAt ?? new Date();
        const completedAt = input.completedAt ?? null;

        await executor.execute(sql`
            UPDATE patients
            SET
                last_completed_appointment_at = CASE
                    WHEN ${completedAt}::timestamptz IS NOT NULL
                     AND (last_completed_appointment_at IS NULL OR ${completedAt}::timestamptz > last_completed_appointment_at)
                    THEN ${completedAt}::timestamptz
                    ELSE last_completed_appointment_at
                END,
                last_activity_type = CASE
                    WHEN last_activity_at IS NULL OR ${occurredAt}::timestamptz > last_activity_at
                    THEN ${input.activityType}
                    ELSE last_activity_type
                END,
                last_department_id = CASE
                    WHEN last_activity_at IS NULL OR ${occurredAt}::timestamptz > last_activity_at
                    THEN ${input.departmentId ?? null}::uuid
                    ELSE last_department_id
                END,
                last_professional_id = CASE
                    WHEN last_activity_at IS NULL OR ${occurredAt}::timestamptz > last_activity_at
                    THEN ${input.professionalId ?? null}::uuid
                    ELSE last_professional_id
                END,
                last_activity_at = CASE
                    WHEN last_activity_at IS NULL OR ${occurredAt}::timestamptz > last_activity_at
                    THEN ${occurredAt}::timestamptz
                    ELSE last_activity_at
                END
            WHERE id = ${input.patientId}::uuid
        `);
        this.metricsInvalidator?.invalidatePatients();
    }

    async recalculate(patientId: string | null | undefined, tx?: TransactionClient): Promise<void> {
        if (!patientId) return;
        const executor = tx ?? this.db;

        await executor.execute(sql`
            WITH activity_events AS (
                SELECT
                    a.patient_id,
                    'appointment'::varchar(40) AS activity_type,
                    COALESCE(a.completed_at, a.in_progress_at, a.waiting_room_at, a.starts_at) AS occurred_at,
                    a.department_id,
                    a.professional_id,
                    a.completed_at
                FROM appointments a
                WHERE a.patient_id = ${patientId}::uuid
                  AND a.status IN ('waiting_room', 'in_progress', 'completed')
                UNION ALL
                SELECT e.patient_id, 'clinical_evolution'::varchar(40), e.occurred_at, e.department_id, e.author_id, NULL::timestamptz
                FROM patient_clinical_evolutions e
                WHERE e.patient_id = ${patientId}::uuid
                UNION ALL
                SELECT d.patient_id, 'document'::varchar(40), d.issued_at, d.department_id, d.professional_id, NULL::timestamptz
                FROM patient_documents d
                WHERE d.patient_id = ${patientId}::uuid
                UNION ALL
                SELECT o.patient_id, 'odontogram'::varchar(40), o.recorded_at, NULL::uuid, o.created_by_id, NULL::timestamptz
                FROM patient_odontograms o
                WHERE o.patient_id = ${patientId}::uuid
                UNION ALL
                SELECT ant.patient_id, 'anthropometry'::varchar(40), ant.recorded_at, NULL::uuid, ant.created_by_id, NULL::timestamptz
                FROM patient_anthropometric_assessments ant
                WHERE ant.patient_id = ${patientId}::uuid
                UNION ALL
                SELECT t.patient_id, 'tomography'::varchar(40), t.created_at, NULL::uuid, t.uploaded_by_id, NULL::timestamptz
                FROM patient_tomographies t
                WHERE t.patient_id = ${patientId}::uuid
                UNION ALL
                SELECT fo.patient_id, 'financial_order'::varchar(40), fo.occurred_at, NULL::uuid, NULL::uuid, NULL::timestamptz
                FROM financial_orders fo
                WHERE fo.patient_id = ${patientId}::uuid
                  AND fo.status <> 'cancelled'
            ),
            latest_activity AS (
                SELECT DISTINCT ON (patient_id)
                    patient_id, occurred_at, activity_type, department_id, professional_id
                FROM activity_events
                ORDER BY patient_id, occurred_at DESC,
                    CASE activity_type
                        WHEN 'appointment' THEN 0
                        WHEN 'clinical_evolution' THEN 1
                        WHEN 'document' THEN 2
                        WHEN 'odontogram' THEN 3
                        WHEN 'anthropometry' THEN 4
                        WHEN 'tomography' THEN 5
                        ELSE 6
                    END
            ),
            completed_appointments AS (
                SELECT patient_id, MAX(completed_at) AS last_completed_appointment_at
                FROM activity_events
                WHERE activity_type = 'appointment' AND completed_at IS NOT NULL
                GROUP BY patient_id
            )
            UPDATE patients p
            SET
                last_activity_at = latest_activity.occurred_at,
                last_activity_type = latest_activity.activity_type,
                last_completed_appointment_at = completed_appointments.last_completed_appointment_at,
                last_department_id = latest_activity.department_id,
                last_professional_id = latest_activity.professional_id
            FROM (SELECT ${patientId}::uuid AS patient_id) target
            LEFT JOIN latest_activity ON latest_activity.patient_id = target.patient_id
            LEFT JOIN completed_appointments ON completed_appointments.patient_id = target.patient_id
            WHERE p.id = target.patient_id
        `);
        this.metricsInvalidator?.invalidatePatients();
    }
}
