import { DatabaseType, TransactionClient } from '@/database';
import { appointments, departments, patients, users, whatsappOutbox, type WhatsappCampaignFilters } from '@/database/schema';
import type { AppointmentStatus } from '@/modules/appointments/types/appointments.types';
import { and, asc, eq, exists, gt, gte, inArray, isNotNull, lte, notExists, or, sql, type SQL } from 'drizzle-orm';

const ACTIVE_APPOINTMENT_STATUSES: readonly AppointmentStatus[] = ['scheduled', 'rescheduled', 'confirmed'];
import type { WhatsappMessageCategory } from './whatsapp-outbox.repository';

export interface AppointmentContext {
    appointmentId: string;
    startsAt: Date;
    appointmentStatus: string;
    appointmentType: string;
    completedAt: Date | null;
    departmentId: string | null;
    departmentName: string | null;
    departmentHideInExternalMessages: boolean;
    professionalId: string | null;
    professionalName: string;
    patientId: string | null;
}

export interface WhatsappReminderCandidate extends AppointmentContext {
    patientFullName: string | null;
    patientSocialName: string | null;
    patientPhone: string | null;
    patientEmail: string | null;
    patientIsIncapable: boolean | null;
    patientBirthDate: string | null;
    patientLegalGuardianPhone: string | null;
    whatsappOptIn: boolean | null;
    whatsappOptOutAt: Date | null;
    whatsappInvalidNumberAt: Date | null;
    whatsappWid: string | null;
    whatsappLastRecallAt: Date | null;
    whatsappLastRecommendationAt: Date | null;
    whatsappLastReviewRequestAt: Date | null;
    whatsappConsecutiveIgnoredRecalls: number | null;
}

export type WhatsappBirthdayCandidate = Omit<
    WhatsappReminderCandidate,
    | 'appointmentId'
    | 'startsAt'
    | 'appointmentStatus'
    | 'appointmentType'
    | 'completedAt'
    | 'departmentId'
    | 'departmentName'
    | 'departmentHideInExternalMessages'
    | 'professionalId'
    | 'professionalName'
> & {
    patientId: string;
};

export interface WhatsappCampaignPatient {
    id: string;
    fullName: string;
    socialName: string | null;
    email: string | null;
    phone: string;
    isIncapable: boolean;
    birthDate: string;
    legalGuardianPhone: string | null;
    whatsappOptIn: boolean;
    whatsappOptOutAt: Date | null;
    whatsappInvalidNumberAt: Date | null;
    whatsappLastRecommendationAt: Date | null;
    whatsappLastRecallAt: Date | null;
    whatsappConsecutiveIgnoredRecalls: number;
    lastCompletedAppointmentAt: Date | null;
    hasFutureAppointment: boolean;
}

export interface PendingAppointmentOutboxRow {
    id: string;
    appointmentId: string;
    category: WhatsappMessageCategory;
    idempotencyKey: string | null;
}

const appointmentContextSelection = {
    appointmentId: appointments.id,
    startsAt: appointments.startsAt,
    appointmentStatus: appointments.status,
    appointmentType: appointments.type,
    completedAt: appointments.completedAt,
    departmentId: appointments.departmentId,
    departmentName: sql<string | null>`COALESCE(${departments.name}, ${appointments.departmentName})`,
    departmentHideInExternalMessages: sql<boolean>`COALESCE(${departments.hideInExternalMessages}, false)`,
    professionalId: appointments.professionalId,
    professionalName: appointments.professionalName,
    patientId: appointments.patientId,
} as const;

const patientCandidateSelection = {
    patientFullName: patients.fullName,
    patientSocialName: patients.socialName,
    patientPhone: patients.phone,
    patientEmail: patients.email,
    patientIsIncapable: patients.isIncapable,
    patientBirthDate: patients.birthDate,
    patientLegalGuardianPhone: patients.legalGuardianPhone,
    whatsappOptIn: patients.whatsappOptIn,
    whatsappOptOutAt: patients.whatsappOptOutAt,
    whatsappInvalidNumberAt: patients.whatsappInvalidNumberAt,
    whatsappWid: patients.whatsappWid,
    whatsappLastRecallAt: patients.whatsappLastRecallAt,
    whatsappLastRecommendationAt: patients.whatsappLastRecommendationAt,
    whatsappLastReviewRequestAt: patients.whatsappLastReviewRequestAt,
    whatsappConsecutiveIgnoredRecalls: patients.whatsappConsecutiveIgnoredRecalls,
} as const;

export interface IWhatsappAutomationRepository {
    findReminderCandidates(input: { startsAtFrom: Date; startsAtTo: Date; statuses?: readonly AppointmentStatus[] }): Promise<WhatsappReminderCandidate[]>;
    findRecommendationCandidates(input: { completedAtFrom: Date; completedAtTo: Date }): Promise<WhatsappReminderCandidate[]>;
    findCreatedCandidates(input: { createdAtFrom: Date; createdAtTo: Date; startsAtAfter: Date }): Promise<WhatsappReminderCandidate[]>;
    findBirthdayCandidates(input: { month: number; day: number }): Promise<WhatsappBirthdayCandidate[]>;
    findPatientsForCampaign(
        filters: WhatsappCampaignFilters,
        now: Date,
        options?: { eligibleOnly?: boolean; limit?: number; excludeCampaignId?: string },
    ): Promise<WhatsappCampaignPatient[]>;
    findAppointmentContextById(appointmentId: string): Promise<AppointmentContext | null>;
    findAppointmentContextsByIds?(appointmentIds: readonly string[]): Promise<Map<string, AppointmentContext>>;
    hasActiveFutureAppointment?(patientId: string, now: Date): Promise<boolean>;
    findPendingAppointmentMessages(limit?: number): Promise<PendingAppointmentOutboxRow[]>;
    findPatientByPhoneForOptOut(localDigits: string): Promise<{ id: string; whatsappOptIn: boolean } | null>;
    findPatientsForOptOut(fromWid: string, localDigits: string): Promise<Array<{ id: string; whatsappOptIn: boolean }>>;
    markNumberChecked(patientId: string, input: { valid: boolean; wid: string | null; checkedAt: Date }): Promise<void>;
    markCategorySent(patientId: string, category: WhatsappMessageCategory, sentAt: Date): Promise<void>;
    markReviewRequestSent(patientId: string, sentAt: Date): Promise<void>;
    revokeWhatsappConsentByReply(patientId: string, now: Date): Promise<void>;
    resetIgnoredRecallsForScheduledPatients(now: Date): Promise<number>;
    listActiveProfessionals(): Promise<Array<{ id: string; name: string }>>;
}

export class DrizzleWhatsappAutomationRepository implements IWhatsappAutomationRepository {
    constructor(private readonly db: DatabaseType) {}

    async findReminderCandidates(input: { startsAtFrom: Date; startsAtTo: Date; statuses?: readonly AppointmentStatus[] }): Promise<WhatsappReminderCandidate[]> {
        const statuses = input.statuses && input.statuses.length > 0 ? input.statuses : ACTIVE_APPOINTMENT_STATUSES;
        return this.db
            .select({
                ...appointmentContextSelection,
                ...patientCandidateSelection,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(
                and(
                    inArray(appointments.status, [...statuses]),
                    gte(appointments.startsAt, input.startsAtFrom),
                    lte(appointments.startsAt, input.startsAtTo),
                    isNotNull(appointments.patientId),
                ),
            )
            .orderBy(asc(appointments.startsAt));
    }

    /** Consultas criadas recentemente (aviso de agendamento). Considera apenas consultas ainda futuras. */
    async findCreatedCandidates(input: { createdAtFrom: Date; createdAtTo: Date; startsAtAfter: Date }): Promise<WhatsappReminderCandidate[]> {
        return this.db
            .select({
                ...appointmentContextSelection,
                ...patientCandidateSelection,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(
                and(
                    inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]),
                    gte(appointments.createdAt, input.createdAtFrom),
                    lte(appointments.createdAt, input.createdAtTo),
                    gte(appointments.startsAt, input.startsAtAfter),
                    isNotNull(appointments.patientId),
                ),
            )
            .orderBy(asc(appointments.createdAt));
    }

    /** Pacientes (com qualquer consentimento, filtrados no job) que fazem aniversário no mês/dia informado (fuso da clínica). */
    async findBirthdayCandidates(input: { month: number; day: number }): Promise<WhatsappBirthdayCandidate[]> {
        return this.db
            .select({
                patientId: sql<string>`${patients.id}`,
                ...patientCandidateSelection,
            })
            .from(patients)
            .where(and(sql`EXTRACT(MONTH FROM ${patients.birthDate}) = ${input.month}`, sql`EXTRACT(DAY FROM ${patients.birthDate}) = ${input.day}`))
            .orderBy(asc(patients.fullName));
    }

    async findRecommendationCandidates(input: { completedAtFrom: Date; completedAtTo: Date }): Promise<WhatsappReminderCandidate[]> {
        return this.db
            .select({
                ...appointmentContextSelection,
                ...patientCandidateSelection,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(
                and(
                    eq(appointments.status, 'completed'),
                    isNotNull(appointments.completedAt),
                    gte(appointments.completedAt, input.completedAtFrom),
                    lte(appointments.completedAt, input.completedAtTo),
                    isNotNull(appointments.patientId),
                ),
            )
            .orderBy(asc(appointments.completedAt));
    }

    async findPatientsForCampaign(
        filters: WhatsappCampaignFilters,
        now: Date,
        options?: { eligibleOnly?: boolean; limit?: number; excludeCampaignId?: string },
    ): Promise<WhatsappCampaignPatient[]> {
        const conditions: SQL[] = [];

        if (options?.eligibleOnly) {
            conditions.push(eq(patients.whatsappOptIn, true));
            conditions.push(sql`${patients.whatsappOptOutAt} IS NULL`);
            conditions.push(sql`${patients.whatsappInvalidNumberAt} IS NULL`);
        }

        if (options?.excludeCampaignId) {
            conditions.push(
                notExists(
                    this.db
                        .select({ id: whatsappOutbox.id })
                        .from(whatsappOutbox)
                        .where(and(eq(whatsappOutbox.campaignId, options.excludeCampaignId), eq(whatsappOutbox.patientId, patients.id))),
                ),
            );
        }

        if (typeof filters.inactiveDaysMin === 'number' && filters.inactiveDaysMin > 0) {
            const minDate = new Date(now.getTime() - filters.inactiveDaysMin * 86_400_000);
            conditions.push(isNotNull(patients.lastCompletedAppointmentAt));
            conditions.push(lte(patients.lastCompletedAppointmentAt, minDate));
        }
        if (typeof filters.inactiveDaysMax === 'number' && filters.inactiveDaysMax > 0) {
            const maxDate = new Date(now.getTime() - filters.inactiveDaysMax * 86_400_000);
            conditions.push(isNotNull(patients.lastCompletedAppointmentAt));
            conditions.push(gte(patients.lastCompletedAppointmentAt, maxDate));
        }
        if (filters.departmentIds && filters.departmentIds.length > 0) {
            conditions.push(inArray(patients.lastDepartmentId, filters.departmentIds));
        }
        if (filters.professionalIds && filters.professionalIds.length > 0) {
            conditions.push(inArray(patients.lastProfessionalId, filters.professionalIds));
        }
        if (filters.coverageTypes && filters.coverageTypes.length > 0) {
            conditions.push(inArray(patients.coverageType, filters.coverageTypes));
        }

        const hasFutureAppointment = exists(
            this.db
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(eq(appointments.patientId, patients.id), inArray(appointments.status, ['scheduled', 'rescheduled', 'confirmed']), gte(appointments.startsAt, now))),
        );

        const rowLimit = Math.max(1, Math.min(options?.limit ?? 5000, 10_000));
        const rows = await this.db
            .select({
                id: patients.id,
                fullName: patients.fullName,
                socialName: patients.socialName,
                email: patients.email,
                phone: patients.phone,
                isIncapable: patients.isIncapable,
                birthDate: patients.birthDate,
                legalGuardianPhone: patients.legalGuardianPhone,
                whatsappOptIn: patients.whatsappOptIn,
                whatsappOptOutAt: patients.whatsappOptOutAt,
                whatsappInvalidNumberAt: patients.whatsappInvalidNumberAt,
                whatsappLastRecommendationAt: patients.whatsappLastRecommendationAt,
                whatsappLastRecallAt: patients.whatsappLastRecallAt,
                whatsappConsecutiveIgnoredRecalls: patients.whatsappConsecutiveIgnoredRecalls,
                lastCompletedAppointmentAt: patients.lastCompletedAppointmentAt,
                hasFutureAppointment: sql<boolean>`${hasFutureAppointment}`,
            })
            .from(patients)
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(asc(patients.fullName))
            .limit(rowLimit);

        return rows.map((row) => ({ ...row, hasFutureAppointment: Boolean(row.hasFutureAppointment) }));
    }

    async findAppointmentContextById(appointmentId: string): Promise<AppointmentContext | null> {
        const [row] = await this.db
            .select(appointmentContextSelection)
            .from(appointments)
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(eq(appointments.id, appointmentId))
            .limit(1);
        return row ?? null;
    }

    async findAppointmentContextsByIds(appointmentIds: readonly string[]): Promise<Map<string, AppointmentContext>> {
        const uniqueIds = [...new Set(appointmentIds)];
        const result = new Map<string, AppointmentContext>();
        if (uniqueIds.length === 0) return result;
        const rows = await this.db
            .select(appointmentContextSelection)
            .from(appointments)
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(inArray(appointments.id, uniqueIds));
        for (const row of rows) {
            result.set(row.appointmentId, row);
        }
        return result;
    }

    async hasActiveFutureAppointment(patientId: string, now: Date): Promise<boolean> {
        const [row] = await this.db
            .select({ id: appointments.id })
            .from(appointments)
            .where(and(eq(appointments.patientId, patientId), inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]), gte(appointments.startsAt, now)))
            .limit(1);
        return Boolean(row);
    }

    async findPendingAppointmentMessages(limit = 200): Promise<PendingAppointmentOutboxRow[]> {
        return this.db
            .select({
                id: whatsappOutbox.id,
                appointmentId: sql<string>`${whatsappOutbox.appointmentId}`,
                category: whatsappOutbox.category,
                idempotencyKey: whatsappOutbox.idempotencyKey,
            })
            .from(whatsappOutbox)
            .where(and(eq(whatsappOutbox.status, 'pending'), inArray(whatsappOutbox.category, ['alert', 'recommendation']), isNotNull(whatsappOutbox.appointmentId)))
            .limit(limit);
    }

    async findPatientByPhoneForOptOut(localDigits: string): Promise<{ id: string; whatsappOptIn: boolean } | null> {
        const [row] = await this.db
            .select({ id: patients.id, whatsappOptIn: patients.whatsappOptIn })
            .from(patients)
            .where(or(eq(patients.phone, localDigits), eq(patients.legalGuardianPhone, localDigits)))
            .limit(1);
        return row ?? null;
    }

    async findPatientsForOptOut(fromWid: string, localDigits: string): Promise<Array<{ id: string; whatsappOptIn: boolean }>> {
        const candidates = new Set<string>();
        if (localDigits) {
            candidates.add(localDigits);
            if (localDigits.length === 10) {
                candidates.add(`${localDigits.slice(0, 2)}9${localDigits.slice(2)}`);
            } else if (localDigits.length === 11 && localDigits[2] === '9') {
                candidates.add(`${localDigits.slice(0, 2)}${localDigits.slice(3)}`);
            }
        }
        const candidateList = Array.from(candidates);
        const matchConditions: SQL[] = [];
        if (fromWid) {
            matchConditions.push(eq(patients.whatsappWid, fromWid));
        }
        if (candidateList.length > 0) {
            matchConditions.push(inArray(patients.phone, candidateList));
            matchConditions.push(inArray(patients.legalGuardianPhone, candidateList));
        }
        if (matchConditions.length === 0) {
            return [];
        }
        return this.db
            .select({ id: patients.id, whatsappOptIn: patients.whatsappOptIn })
            .from(patients)
            .where(and(eq(patients.whatsappOptIn, true), or(...matchConditions)));
    }

    /** Não altera `updated_at` de propósito: evita conflito 409 com a recepção editando o cadastro. */
    async markNumberChecked(patientId: string, input: { valid: boolean; wid: string | null; checkedAt: Date }): Promise<void> {
        await this.db
            .update(patients)
            .set({
                whatsappWid: input.valid ? input.wid : null,
                whatsappWidCheckedAt: input.checkedAt,
                whatsappInvalidNumberAt: input.valid ? null : input.checkedAt,
            })
            .where(eq(patients.id, patientId));
    }

    async listActiveProfessionals(): Promise<Array<{ id: string; name: string }>> {
        const rows = await this.db
            .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
            .from(users)
            .where(eq(users.isActive, true))
            .orderBy(asc(users.firstName), asc(users.lastName))
            .limit(500);
        return rows.map((row) => ({ id: row.id, name: `${row.firstName} ${row.lastName}`.trim() }));
    }

    async markCategorySent(patientId: string, category: WhatsappMessageCategory, sentAt: Date): Promise<void> {
        if (category === 'recommendation') {
            await this.db.update(patients).set({ whatsappLastRecommendationAt: sentAt }).where(eq(patients.id, patientId));
            return;
        }
        if (category === 'recall') {
            await this.db
                .update(patients)
                .set({
                    whatsappLastRecallAt: sentAt,
                    whatsappConsecutiveIgnoredRecalls: sql`${patients.whatsappConsecutiveIgnoredRecalls} + 1`,
                })
                .where(eq(patients.id, patientId));
        }
    }

    async markReviewRequestSent(patientId: string, sentAt: Date): Promise<void> {
        await this.db.update(patients).set({ whatsappLastReviewRequestAt: sentAt }).where(eq(patients.id, patientId));
    }

    async revokeWhatsappConsentByReply(patientId: string, now: Date, tx?: TransactionClient): Promise<void> {
        const executor = tx ?? this.db;
        await executor.update(patients).set({ whatsappOptIn: false, whatsappOptOutAt: now }).where(eq(patients.id, patientId));
    }

    /**
     * Regra de fadiga: paciente com novo agendamento ativo volta a ter direito a chamadas de retorno.
     * Feito aqui (e não num hook de appointments) para manter os módulos desacoplados.
     */
    async resetIgnoredRecallsForScheduledPatients(now: Date): Promise<number> {
        const hasFutureAppointment = exists(
            this.db
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(eq(appointments.patientId, patients.id), inArray(appointments.status, ['scheduled', 'rescheduled', 'confirmed']), gte(appointments.startsAt, now))),
        );
        const updated = await this.db
            .update(patients)
            .set({ whatsappConsecutiveIgnoredRecalls: 0 })
            .where(and(gt(patients.whatsappConsecutiveIgnoredRecalls, 0), hasFutureAppointment))
            .returning({ id: patients.id });
        return updated.length;
    }
}
