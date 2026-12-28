import { normalizeDigits } from '@/common/utils/cpf';
import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import {
    appointments,
    patientAccessGrants,
    patientAnthropometricAssessments,
    patientClinicalEvolutions,
    patientClinicalProfiles,
    patientDocuments,
    patientOdontograms,
    patients,
    patientTomographies,
    patientTomographyImports,
} from '@/database/schema';
import { and, count, desc, eq, exists, gt, gte, ilike, isNotNull, isNull, like, lte, ne, or, SQL, sql } from 'drizzle-orm';
import { IPatientAccessLinkRepository } from '../shared/patient-access-policy';
import { CreatePatientPersistenceInput, Patient, PatientListAccessScope, PatientsFilters, PatientsFindManyResponse, UpdatePatientPersistenceInput } from './patients.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEARCH_REGEX = /^[0-9.\-()\s/]+$/;

const PATIENT_LIST_COLUMNS = {
    id: patients.id,
    fullName: patients.fullName,
    socialName: patients.socialName,
    cpf: patients.cpf,
    birthDate: patients.birthDate,
    biologicalSex: patients.biologicalSex,
    isIncapable: patients.isIncapable,
    phone: patients.phone,
    email: patients.email,
    coverageType: patients.coverageType,
    insuranceName: patients.insuranceName,
    insuranceCardNumber: patients.insuranceCardNumber,
    insurancePlan: patients.insurancePlan,
    avatarUploadId: patients.avatarUploadId,
    createdAt: patients.createdAt,
    updatedAt: patients.updatedAt,
};

export interface IPatientsRepository {
    findMany(page: number, limit: number, filters?: PatientsFilters, accessScope?: PatientListAccessScope): Promise<PatientsFindManyResponse>;
    findById(id: string): Promise<Patient | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<Patient | null>;
    hasClinicalRecords(patientId: string, db?: TransactionClient): Promise<boolean>;
    create(data: CreatePatientPersistenceInput, db?: TransactionClient): Promise<Patient>;
    update(id: string, data: UpdatePatientPersistenceInput, db?: TransactionClient): Promise<Patient | null>;
    updateAvatar(id: string, avatarUploadId: string | null, updatedById: string, db?: TransactionClient): Promise<Patient | null>;
    delete(id: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export function buildScopedPatientAccessCondition(db: DatabaseType, actorId: string): SQL {
    return or(
        exists(
            db
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(eq(appointments.patientId, patients.id), eq(appointments.professionalId, actorId), ne(appointments.status, 'cancelled'))),
        ),
        exists(
            db
                .select({ id: patientClinicalEvolutions.id })
                .from(patientClinicalEvolutions)
                .where(and(eq(patientClinicalEvolutions.patientId, patients.id), eq(patientClinicalEvolutions.authorId, actorId))),
        ),
        exists(
            db
                .select({ id: patientAccessGrants.id })
                .from(patientAccessGrants)
                .where(
                    and(
                        eq(patientAccessGrants.patientId, patients.id),
                        eq(patientAccessGrants.granteeUserId, actorId),
                        or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, sql`now()`)),
                    ),
                ),
        ),
    )!;
}

export class DrizzlePatientsRepository implements IPatientsRepository, IPatientAccessLinkRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: PatientsFilters, accessScope?: PatientListAccessScope): Promise<PatientsFindManyResponse> {
        const offset = (page - 1) * limit;
        const conditions: SQL[] = [];
        if (accessScope?.scope === 'scoped') {
            conditions.push(buildScopedPatientAccessCondition(this.db, accessScope.actorId));
        }
        if (filters?.search) {
            const rawSearch = filters.search.trim();
            const searchDigits = normalizeDigits(rawSearch);
            const isNumericOnlySearch = NUMERIC_SEARCH_REGEX.test(rawSearch);
            if (isNumericOnlySearch && searchDigits.length >= 2) {
                const numericOrConditions: SQL[] = [];
                if (searchDigits.length === 11) {
                    numericOrConditions.push(eq(patients.cpf, searchDigits));
                }
                if (searchDigits.length >= 3) {
                    numericOrConditions.push(like(patients.phone, `%${searchDigits}%`));
                }
                if (numericOrConditions.length > 0) {
                    conditions.push(numericOrConditions.length === 1 ? numericOrConditions[0] : or(...numericOrConditions)!);
                } else {
                    conditions.push(sql`false`);
                }
            } else {
                const textPattern = `%${escapeLikePattern(rawSearch)}%`;
                const searchOrConditions = [
                    ilike(patients.fullName, textPattern),
                    ilike(patients.socialName, textPattern),
                    ilike(patients.email, textPattern),
                    ilike(patients.insuranceName, textPattern),
                ];
                if (searchDigits.length >= 3) {
                    const digitsPattern = `%${searchDigits}%`;
                    searchOrConditions.push(like(patients.phone, digitsPattern));
                }
                conditions.push(or(...searchOrConditions)!);
            }
        }
        if (filters?.coverageType) {
            conditions.push(eq(patients.coverageType, filters.coverageType));
        }
        if (filters?.startDate) {
            conditions.push(gte(patients.createdAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(patients.createdAt, filters.endDate));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ count: count() }).from(patients).where(whereClause);
        const total = Number(countResult?.count ?? 0);
        if (total === 0 || offset >= total) {
            return { patients: [], total };
        }
        const items = await this.db.select(PATIENT_LIST_COLUMNS).from(patients).where(whereClause).orderBy(desc(patients.createdAt), desc(patients.id)).limit(limit).offset(offset);
        return {
            patients: items,
            total,
        };
    }

    async findById(id: string): Promise<Patient | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [result] = await this.db.select().from(patients).where(eq(patients.id, id));
        return result || null;
    }

    async findByIdForUpdate(id: string, db: TransactionClient): Promise<Patient | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [result] = await db.select().from(patients).where(eq(patients.id, id)).for('update');
        return result || null;
    }

    async hasClinicalRecords(patientId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(patientId)) {
            return false;
        }
        const executor = db || this.db;
        const [profile] = await executor.select({ id: patientClinicalProfiles.id }).from(patientClinicalProfiles).where(eq(patientClinicalProfiles.patientId, patientId)).limit(1);
        if (profile) {
            return true;
        }
        const [evolution] = await executor
            .select({ id: patientClinicalEvolutions.id })
            .from(patientClinicalEvolutions)
            .where(eq(patientClinicalEvolutions.patientId, patientId))
            .limit(1);
        if (evolution) {
            return true;
        }
        const [tomography] = await executor
            .select({ id: patientTomographies.id })
            .from(patientTomographies)
            .where(eq(patientTomographies.patientId, patientId))
            .limit(1);
        if (tomography) {
            return true;
        }
        const [document] = await executor
            .select({ id: patientDocuments.id })
            .from(patientDocuments)
            .where(eq(patientDocuments.patientId, patientId))
            .limit(1);
        if (document) {
            return true;
        }
        const [odontogram] = await executor
            .select({ id: patientOdontograms.id })
            .from(patientOdontograms)
            .where(eq(patientOdontograms.patientId, patientId))
            .limit(1);
        if (odontogram) {
            return true;
        }
        const [anthropometry] = await executor
            .select({ id: patientAnthropometricAssessments.id })
            .from(patientAnthropometricAssessments)
            .where(eq(patientAnthropometricAssessments.patientId, patientId))
            .limit(1);
        if (anthropometry) {
            return true;
        }
        const [activeImport] = await executor
            .select({ id: patientTomographyImports.id })
            .from(patientTomographyImports)
            .where(and(eq(patientTomographyImports.patientId, patientId), sql`${patientTomographyImports.status} IN ('pending_upload', 'queued', 'processing')`))
            .limit(1);
        return Boolean(activeImport);
    }

    async hasDirectLinkToPatient(actorId: string, patientId: string): Promise<boolean> {
        if (!UUID_REGEX.test(actorId) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const [appointmentLink, evolutionLink, grantLink] = await Promise.all([
            this.db
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(eq(appointments.patientId, patientId), eq(appointments.professionalId, actorId), ne(appointments.status, 'cancelled')))
                .limit(1),
            this.db
                .select({ id: patientClinicalEvolutions.id })
                .from(patientClinicalEvolutions)
                .where(and(eq(patientClinicalEvolutions.patientId, patientId), eq(patientClinicalEvolutions.authorId, actorId)))
                .limit(1),
            this.db
                .select({ id: patientAccessGrants.id })
                .from(patientAccessGrants)
                .where(
                    and(
                        eq(patientAccessGrants.patientId, patientId),
                        eq(patientAccessGrants.granteeUserId, actorId),
                        or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, sql`now()`)),
                    ),
                )
                .limit(1),
        ]);
        return appointmentLink.length > 0 || evolutionLink.length > 0 || grantLink.length > 0;
    }

    async hasAnyAccessiblePatient(actorId: string): Promise<boolean> {
        if (!UUID_REGEX.test(actorId)) {
            return false;
        }
        const [appointmentLink, evolutionLink, grantLink] = await Promise.all([
            this.db
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(isNotNull(appointments.patientId), eq(appointments.professionalId, actorId), ne(appointments.status, 'cancelled')))
                .limit(1),
            this.db.select({ id: patientClinicalEvolutions.id }).from(patientClinicalEvolutions).where(eq(patientClinicalEvolutions.authorId, actorId)).limit(1),
            this.db
                .select({ id: patientAccessGrants.id })
                .from(patientAccessGrants)
                .where(and(eq(patientAccessGrants.granteeUserId, actorId), or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, sql`now()`))))
                .limit(1),
        ]);
        return appointmentLink.length > 0 || evolutionLink.length > 0 || grantLink.length > 0;
    }

    async create(data: CreatePatientPersistenceInput, db?: TransactionClient): Promise<Patient> {
        const executor = db || this.db;
        const [created] = await executor.insert(patients).values(data).returning();
        return created;
    }

    async update(id: string, data: UpdatePatientPersistenceInput, db?: TransactionClient): Promise<Patient | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [updated] = await executor
            .update(patients)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patients.updatedAt} + interval '1 millisecond')` })
            .where(eq(patients.id, id))
            .returning();
        return updated || null;
    }

    async updateAvatar(id: string, avatarUploadId: string | null, updatedById: string, db?: TransactionClient): Promise<Patient | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(updatedById)) {
            return null;
        }
        if (avatarUploadId !== null && !UUID_REGEX.test(avatarUploadId)) {
            return null;
        }
        const executor = db || this.db;
        const [updated] = await executor
            .update(patients)
            .set({
                avatarUploadId,
                updatedById,
                updatedAt: sql`GREATEST(now(), ${patients.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(patients.id, id))
            .returning();
        return updated || null;
    }

    async delete(id: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor.delete(patients).where(eq(patients.id, id)).returning({ id: patients.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return await this.db.transaction(fn);
    }
}
