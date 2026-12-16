import { DatabaseType, TransactionClient } from '@/database';
import { appointmentAccessGrants, users } from '@/database/schema';
import { and, desc, eq, gt, isNotNull, isNull, lte, or, SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AppointmentGrantRecord, AppointmentGrantView, CreateAppointmentGrantPersistenceInput, ListAppointmentGrantsFilter } from '../types/appointments.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AppointmentGrantKeyCriteria {
    granteeUserId: string;
    targetProfessionalId: string;
    asOf?: Date;
}

export interface ActiveAppointmentGrantsByUser {
    readProfessionalIds: string[];
    manageProfessionalIds: string[];
}

export interface IAppointmentGrantsRepository {
    create(data: CreateAppointmentGrantPersistenceInput, db?: TransactionClient): Promise<AppointmentGrantRecord>;
    findViewById(id: string, db?: TransactionClient): Promise<AppointmentGrantView | null>;
    deleteById(id: string, db?: TransactionClient): Promise<AppointmentGrantRecord | null>;
    deleteExpiredMatching(criteria: AppointmentGrantKeyCriteria, db?: TransactionClient): Promise<number>;
    findActiveMatching(criteria: AppointmentGrantKeyCriteria, db?: TransactionClient): Promise<AppointmentGrantRecord | null>;
    listGrants(filter: ListAppointmentGrantsFilter): Promise<AppointmentGrantView[]>;
    findActiveGrantsForUser(granteeUserId: string, asOf?: Date): Promise<ActiveAppointmentGrantsByUser>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function composeName(first: string | null | undefined, last: string | null | undefined, fallback: string): string {
    const joined = [first, last].filter(Boolean).join(' ').trim();
    return joined || fallback;
}

export class DrizzleAppointmentGrantsRepository implements IAppointmentGrantsRepository {
    constructor(private readonly db: DatabaseType) {}

    private baseViewSelect(executor: DatabaseType | TransactionClient = this.db) {
        const granteeUsers = alias(users, 'apt_grant_grantee_users');
        const targetUsers = alias(users, 'apt_grant_target_users');
        const grantorUsers = alias(users, 'apt_grant_granted_by_users');

        return executor
            .select({
                grant: appointmentAccessGrants,
                granteeFirstName: granteeUsers.firstName,
                granteeLastName: granteeUsers.lastName,
                granteeEmail: granteeUsers.email,
                targetFirstName: targetUsers.firstName,
                targetLastName: targetUsers.lastName,
                targetEmail: targetUsers.email,
                grantedByFirstName: grantorUsers.firstName,
                grantedByLastName: grantorUsers.lastName,
                grantedByEmail: grantorUsers.email,
            })
            .from(appointmentAccessGrants)
            .innerJoin(granteeUsers, eq(appointmentAccessGrants.granteeUserId, granteeUsers.id))
            .innerJoin(targetUsers, eq(appointmentAccessGrants.targetProfessionalId, targetUsers.id))
            .leftJoin(grantorUsers, eq(appointmentAccessGrants.grantedById, grantorUsers.id));
    }

    private mapViewRow(row: {
        grant: AppointmentGrantRecord;
        granteeFirstName: string | null;
        granteeLastName: string | null;
        granteeEmail: string;
        targetFirstName: string | null;
        targetLastName: string | null;
        targetEmail: string;
        grantedByFirstName: string | null;
        grantedByLastName: string | null;
        grantedByEmail: string | null;
    }): AppointmentGrantView {
        return {
            id: row.grant.id,
            grantee: {
                id: row.grant.granteeUserId,
                name: composeName(row.granteeFirstName, row.granteeLastName, row.granteeEmail),
            },
            targetProfessional: {
                id: row.grant.targetProfessionalId,
                name: composeName(row.targetFirstName, row.targetLastName, row.targetEmail),
            },
            accessLevel: row.grant.accessLevel,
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

    async create(data: CreateAppointmentGrantPersistenceInput, db?: TransactionClient): Promise<AppointmentGrantRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(appointmentAccessGrants).values(data).returning();
        return created;
    }

    async findViewById(id: string, db?: TransactionClient): Promise<AppointmentGrantView | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [row] = await this.baseViewSelect(db || this.db)
            .where(eq(appointmentAccessGrants.id, id))
            .limit(1);
        return row ? this.mapViewRow(row) : null;
    }

    async deleteById(id: string, db?: TransactionClient): Promise<AppointmentGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [deleted] = await executor.delete(appointmentAccessGrants).where(eq(appointmentAccessGrants.id, id)).returning();
        return deleted ?? null;
    }

    async deleteExpiredMatching(criteria: AppointmentGrantKeyCriteria, db?: TransactionClient): Promise<number> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const deleted = await executor
            .delete(appointmentAccessGrants)
            .where(
                and(
                    eq(appointmentAccessGrants.granteeUserId, criteria.granteeUserId),
                    eq(appointmentAccessGrants.targetProfessionalId, criteria.targetProfessionalId),
                    isNotNull(appointmentAccessGrants.expiresAt),
                    lte(appointmentAccessGrants.expiresAt, refDate),
                ),
            )
            .returning({ id: appointmentAccessGrants.id });
        return deleted.length;
    }

    async findActiveMatching(criteria: AppointmentGrantKeyCriteria, db?: TransactionClient): Promise<AppointmentGrantRecord | null> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const [found] = await executor
            .select()
            .from(appointmentAccessGrants)
            .where(
                and(
                    eq(appointmentAccessGrants.granteeUserId, criteria.granteeUserId),
                    eq(appointmentAccessGrants.targetProfessionalId, criteria.targetProfessionalId),
                    or(isNull(appointmentAccessGrants.expiresAt), gt(appointmentAccessGrants.expiresAt, refDate)),
                ),
            )
            .limit(1);
        return found ?? null;
    }

    async listGrants(filter: ListAppointmentGrantsFilter): Promise<AppointmentGrantView[]> {
        if (filter.granteeUserId && !UUID_REGEX.test(filter.granteeUserId)) {
            return [];
        }
        if (filter.targetProfessionalId && !UUID_REGEX.test(filter.targetProfessionalId)) {
            return [];
        }
        const conditions: SQL[] = [];
        if (filter.granteeUserId) {
            conditions.push(eq(appointmentAccessGrants.granteeUserId, filter.granteeUserId));
        }
        if (filter.targetProfessionalId) {
            conditions.push(eq(appointmentAccessGrants.targetProfessionalId, filter.targetProfessionalId));
        }
        if (!filter.includeExpired) {
            const refDate = filter.asOf ?? new Date();
            conditions.push(or(isNull(appointmentAccessGrants.expiresAt), gt(appointmentAccessGrants.expiresAt, refDate))!);
        }
        const boundedLimit = Math.max(1, Math.min(filter.limit ?? 100, 200));
        const rows = await this.baseViewSelect()
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(appointmentAccessGrants.createdAt), desc(appointmentAccessGrants.id))
            .limit(boundedLimit);
        return rows.map((row) => this.mapViewRow(row));
    }

    async findActiveGrantsForUser(granteeUserId: string, asOf?: Date): Promise<ActiveAppointmentGrantsByUser> {
        if (!UUID_REGEX.test(granteeUserId)) {
            return { readProfessionalIds: [], manageProfessionalIds: [] };
        }
        const refDate = asOf ?? new Date();
        const rows = await this.db
            .select({
                targetProfessionalId: appointmentAccessGrants.targetProfessionalId,
                accessLevel: appointmentAccessGrants.accessLevel,
            })
            .from(appointmentAccessGrants)
            .where(and(eq(appointmentAccessGrants.granteeUserId, granteeUserId), or(isNull(appointmentAccessGrants.expiresAt), gt(appointmentAccessGrants.expiresAt, refDate))));

        const readIds = new Set<string>();
        const manageIds = new Set<string>();
        for (const row of rows) {
            if (row.accessLevel === 'manage') {
                manageIds.add(row.targetProfessionalId);
            } else {
                readIds.add(row.targetProfessionalId);
            }
        }
        return {
            readProfessionalIds: [...readIds],
            manageProfessionalIds: [...manageIds],
        };
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
