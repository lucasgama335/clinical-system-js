import { DatabaseType, TransactionClient } from '@/database';
import { patientAccessGrants, patients, users } from '@/database/schema';
import { and, desc, eq, gt, isNotNull, isNull, lte, or, SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreatePatientAccessGrantPersistenceInput,
    ListPatientAccessGrantsFilter,
    PatientAccessGrantRecord,
    PatientAccessGrantView,
} from './patient-access-grants.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PatientAccessGrantKeyCriteria {
    granteeUserId: string;
    patientId: string;
    asOf?: Date;
}

export interface IPatientAccessGrantsRepository {
    create(data: CreatePatientAccessGrantPersistenceInput, db?: TransactionClient): Promise<PatientAccessGrantRecord>;
    findViewById(id: string, db?: TransactionClient): Promise<PatientAccessGrantView | null>;
    deleteById(id: string, db?: TransactionClient): Promise<PatientAccessGrantRecord | null>;
    deleteExpiredMatching(criteria: PatientAccessGrantKeyCriteria, db?: TransactionClient): Promise<number>;
    findActiveMatching(criteria: PatientAccessGrantKeyCriteria, db?: TransactionClient): Promise<PatientAccessGrantRecord | null>;
    listGrants(filter: ListPatientAccessGrantsFilter): Promise<PatientAccessGrantView[]>;
    hasActiveGrant(granteeUserId: string, patientId: string, asOf?: Date): Promise<boolean>;
    hasAnyActiveGrant(granteeUserId: string, asOf?: Date): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function composeName(first: string | null | undefined, last: string | null | undefined, fallback: string): string {
    const joined = [first, last].filter(Boolean).join(' ').trim();
    return joined || fallback;
}

export class DrizzlePatientAccessGrantsRepository implements IPatientAccessGrantsRepository {
    constructor(private readonly db: DatabaseType) {}

    private baseViewSelect(executor: DatabaseType | TransactionClient = this.db) {
        const granteeUsers = alias(users, 'patient_grant_grantee_users');
        const grantorUsers = alias(users, 'patient_grant_granted_by_users');

        return executor
            .select({
                grant: patientAccessGrants,
                granteeFirstName: granteeUsers.firstName,
                granteeLastName: granteeUsers.lastName,
                granteeEmail: granteeUsers.email,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                grantedByFirstName: grantorUsers.firstName,
                grantedByLastName: grantorUsers.lastName,
                grantedByEmail: grantorUsers.email,
            })
            .from(patientAccessGrants)
            .innerJoin(granteeUsers, eq(patientAccessGrants.granteeUserId, granteeUsers.id))
            .innerJoin(patients, eq(patientAccessGrants.patientId, patients.id))
            .leftJoin(grantorUsers, eq(patientAccessGrants.grantedById, grantorUsers.id));
    }

    private mapViewRow(row: {
        grant: PatientAccessGrantRecord;
        granteeFirstName: string | null;
        granteeLastName: string | null;
        granteeEmail: string;
        patientFullName: string;
        patientSocialName: string | null;
        grantedByFirstName: string | null;
        grantedByLastName: string | null;
        grantedByEmail: string | null;
    }): PatientAccessGrantView {
        return {
            id: row.grant.id,
            grantee: {
                id: row.grant.granteeUserId,
                name: composeName(row.granteeFirstName, row.granteeLastName, row.granteeEmail),
            },
            patient: {
                id: row.grant.patientId,
                name: (row.patientSocialName ?? '').trim() || row.patientFullName.trim(),
            },
            expiresAt: row.grant.expiresAt,
            reason: row.grant.reason,
            grantedBy: row.grant.grantedById
                ? {
                      id: row.grant.grantedById,
                      name: composeName(row.grantedByFirstName, row.grantedByLastName, row.grantedByEmail ?? 'Administrador'),
                  }
                : null,
            createdAt: row.grant.createdAt,
        };
    }

    async create(data: CreatePatientAccessGrantPersistenceInput, db?: TransactionClient): Promise<PatientAccessGrantRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientAccessGrants).values(data).returning();
        return created;
    }

    async findViewById(id: string, db?: TransactionClient): Promise<PatientAccessGrantView | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [row] = await this.baseViewSelect(db || this.db)
            .where(eq(patientAccessGrants.id, id))
            .limit(1);
        return row ? this.mapViewRow(row) : null;
    }

    async deleteById(id: string, db?: TransactionClient): Promise<PatientAccessGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [deleted] = await executor.delete(patientAccessGrants).where(eq(patientAccessGrants.id, id)).returning();
        return deleted ?? null;
    }

    async deleteExpiredMatching(criteria: PatientAccessGrantKeyCriteria, db?: TransactionClient): Promise<number> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const deleted = await executor
            .delete(patientAccessGrants)
            .where(
                and(
                    eq(patientAccessGrants.granteeUserId, criteria.granteeUserId),
                    eq(patientAccessGrants.patientId, criteria.patientId),
                    isNotNull(patientAccessGrants.expiresAt),
                    lte(patientAccessGrants.expiresAt, refDate),
                ),
            )
            .returning({ id: patientAccessGrants.id });
        return deleted.length;
    }

    async findActiveMatching(criteria: PatientAccessGrantKeyCriteria, db?: TransactionClient): Promise<PatientAccessGrantRecord | null> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const [found] = await executor
            .select()
            .from(patientAccessGrants)
            .where(
                and(
                    eq(patientAccessGrants.granteeUserId, criteria.granteeUserId),
                    eq(patientAccessGrants.patientId, criteria.patientId),
                    or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, refDate)),
                ),
            )
            .limit(1);
        return found ?? null;
    }

    async listGrants(filter: ListPatientAccessGrantsFilter): Promise<PatientAccessGrantView[]> {
        if (filter.granteeUserId && !UUID_REGEX.test(filter.granteeUserId)) {
            return [];
        }
        if (filter.patientId && !UUID_REGEX.test(filter.patientId)) {
            return [];
        }
        const conditions: SQL[] = [];
        if (filter.granteeUserId) {
            conditions.push(eq(patientAccessGrants.granteeUserId, filter.granteeUserId));
        }
        if (filter.patientId) {
            conditions.push(eq(patientAccessGrants.patientId, filter.patientId));
        }
        if (!filter.includeExpired) {
            const refDate = filter.asOf ?? new Date();
            conditions.push(or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, refDate))!);
        }
        const boundedLimit = Math.max(1, Math.min(filter.limit ?? 100, 200));
        const rows = await this.baseViewSelect()
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(patientAccessGrants.createdAt), desc(patientAccessGrants.id))
            .limit(boundedLimit);
        return rows.map((row) => this.mapViewRow(row));
    }

    async hasActiveGrant(granteeUserId: string, patientId: string, asOf?: Date): Promise<boolean> {
        if (!UUID_REGEX.test(granteeUserId) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const refDate = asOf ?? new Date();
        const [found] = await this.db
            .select({ id: patientAccessGrants.id })
            .from(patientAccessGrants)
            .where(
                and(
                    eq(patientAccessGrants.granteeUserId, granteeUserId),
                    eq(patientAccessGrants.patientId, patientId),
                    or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, refDate)),
                ),
            )
            .limit(1);
        return Boolean(found);
    }

    async hasAnyActiveGrant(granteeUserId: string, asOf?: Date): Promise<boolean> {
        if (!UUID_REGEX.test(granteeUserId)) {
            return false;
        }
        const refDate = asOf ?? new Date();
        const [found] = await this.db
            .select({ id: patientAccessGrants.id })
            .from(patientAccessGrants)
            .where(and(eq(patientAccessGrants.granteeUserId, granteeUserId), or(isNull(patientAccessGrants.expiresAt), gt(patientAccessGrants.expiresAt, refDate))))
            .limit(1);
        return Boolean(found);
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
