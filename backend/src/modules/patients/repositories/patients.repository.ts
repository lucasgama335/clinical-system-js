import { normalizeDigits } from '@/common/utils/cpf';
import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { patientClinicalEvolutions, patientClinicalProfiles, patients } from '@/database/schema';
import { and, count, desc, eq, gte, ilike, like, lte, or, SQL, sql } from 'drizzle-orm';
import { CreatePatientPersistenceInput, Patient, PatientsFilters, PatientsFindManyResponse, UpdatePatientPersistenceInput } from '../types/patients.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEARCH_REGEX = /^[0-9.\-()\s/]+$/;

// Minimização LGPD: listagem trafega apenas os dados operacionais necessários para identificação e contato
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
    createdAt: patients.createdAt,
    updatedAt: patients.updatedAt,
};

export interface IPatientsRepository {
    findMany(page: number, limit: number, filters?: PatientsFilters): Promise<PatientsFindManyResponse>;
    findById(id: string): Promise<Patient | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<Patient | null>;
    hasClinicalRecords(patientId: string, db?: TransactionClient): Promise<boolean>;
    create(data: CreatePatientPersistenceInput, db?: TransactionClient): Promise<Patient>;
    update(id: string, data: UpdatePatientPersistenceInput, db?: TransactionClient): Promise<Patient | null>;
    delete(id: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePatientsRepository implements IPatientsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: PatientsFilters): Promise<PatientsFindManyResponse> {
        const offset = (page - 1) * limit;
        const conditions = [];

        if (filters?.search) {
            const rawSearch = filters.search.trim();
            const searchDigits = normalizeDigits(rawSearch);
            const isNumericOnlySearch = NUMERIC_SEARCH_REGEX.test(rawSearch);

            if (isNumericOnlySearch && searchDigits.length >= 2) {
                // Busca puramente numérica: só casa CPF por igualdade exata (11 dígitos), evitando oráculo de reconstrução parcial de CPF
                const numericOrConditions: SQL[] = [];
                if (searchDigits.length === 11) {
                    numericOrConditions.push(eq(patients.cpf, searchDigits));
                }
                if (searchDigits.length >= 3) {
                    numericOrConditions.push(like(patients.phone, `%${searchDigits}%`));
                }
                if (numericOrConditions.length > 0) {
                    conditions.push(numericOrConditions.length === 1 ? numericOrConditions[0] : or(...numericOrConditions));
                } else {
                    conditions.push(sql`false`);
                }
            } else {
                const textPattern = `%${escapeLikePattern(rawSearch)}%`;
                // Todas as colunas abaixo possuem índice GIN (gin_trgm_ops) para permitir BitmapOr sem Seq Scan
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

                conditions.push(or(...searchOrConditions));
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
        const [profile] = await executor
            .select({ id: patientClinicalProfiles.id })
            .from(patientClinicalProfiles)
            .where(eq(patientClinicalProfiles.patientId, patientId))
            .limit(1);
        if (profile) {
            return true;
        }

        const [evolution] = await executor
            .select({ id: patientClinicalEvolutions.id })
            .from(patientClinicalEvolutions)
            .where(eq(patientClinicalEvolutions.patientId, patientId))
            .limit(1);
        return Boolean(evolution);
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
