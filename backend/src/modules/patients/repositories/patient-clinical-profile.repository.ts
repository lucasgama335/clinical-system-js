import { DatabaseType, TransactionClient } from '@/database';
import { patientClinicalProfiles, users } from '@/database/schema';
import { eq, sql } from 'drizzle-orm';
import { PatientClinicalProfileRecord, UpsertPatientClinicalProfilePersistenceInput } from '../types/patient-clinical-profile.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PatientClinicalProfileWithActor {
    profile: PatientClinicalProfileRecord;
    updatedByName: string | null;
}

export interface IPatientClinicalProfileRepository {
    findByPatientId(patientId: string): Promise<PatientClinicalProfileWithActor | null>;
    findByPatientIdForUpdate(patientId: string, db: TransactionClient): Promise<PatientClinicalProfileRecord | null>;
    create(data: UpsertPatientClinicalProfilePersistenceInput, db?: TransactionClient): Promise<PatientClinicalProfileRecord>;
    update(patientId: string, data: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId'>, db?: TransactionClient): Promise<PatientClinicalProfileRecord | null>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePatientClinicalProfileRepository implements IPatientClinicalProfileRepository {
    constructor(private readonly db: DatabaseType) {}

    async findByPatientId(patientId: string): Promise<PatientClinicalProfileWithActor | null> {
        if (!UUID_REGEX.test(patientId)) {
            return null;
        }

        const [row] = await this.db
            .select({
                profile: patientClinicalProfiles,
                actorFirstName: users.firstName,
                actorLastName: users.lastName,
            })
            .from(patientClinicalProfiles)
            .leftJoin(users, eq(patientClinicalProfiles.updatedById, users.id))
            .where(eq(patientClinicalProfiles.patientId, patientId));

        if (!row) {
            return null;
        }

        const liveActorName = [row.actorFirstName, row.actorLastName].filter(Boolean).join(' ').trim();
        const updatedByName = liveActorName || row.profile.updatedByName?.trim() || null;

        return {
            profile: row.profile,
            updatedByName,
        };
    }

    async findByPatientIdForUpdate(patientId: string, db: TransactionClient): Promise<PatientClinicalProfileRecord | null> {
        if (!UUID_REGEX.test(patientId)) {
            return null;
        }

        const [row] = await db.select().from(patientClinicalProfiles).where(eq(patientClinicalProfiles.patientId, patientId)).for('update');

        return row ?? null;
    }

    async create(data: UpsertPatientClinicalProfilePersistenceInput, db?: TransactionClient): Promise<PatientClinicalProfileRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientClinicalProfiles).values(data).returning();
        return created;
    }

    async update(patientId: string, data: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId'>, db?: TransactionClient): Promise<PatientClinicalProfileRecord | null> {
        if (!UUID_REGEX.test(patientId)) {
            return null;
        }

        const executor = db || this.db;
        const [updated] = await executor
            .update(patientClinicalProfiles)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patientClinicalProfiles.updatedAt} + interval '1 millisecond')` })
            .where(eq(patientClinicalProfiles.patientId, patientId))
            .returning();

        return updated ?? null;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
