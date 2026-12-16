import { DatabaseType, TransactionClient } from '@/database';
import { clinicalEvolutionAccessGrants, departments, patients, users } from '@/database/schema';
import { and, desc, eq, gt, isNotNull, isNull, lte, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    ActiveClinicalEvolutionGrantMatchCriteria,
    ActiveClinicalEvolutionGrantTargetFilter,
    ClinicalEvolutionGrantRecord,
    ClinicalEvolutionGrantView,
    CreateClinicalEvolutionGrantPersistenceInput,
    ListClinicalEvolutionGrantsFilter,
} from '../types/patient-clinical-evolution-grants.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ClinicalEvolutionGrantKeyCriteria {
    granteeUserId: string;
    patientId: string | null;
    targetType: 'author' | 'department';
    targetAuthorId: string | null;
    targetDepartmentId: string | null;
    asOf?: Date;
}

export interface IPatientClinicalEvolutionGrantsRepository {
    create(data: CreateClinicalEvolutionGrantPersistenceInput, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord>;
    findById(id: string): Promise<ClinicalEvolutionGrantRecord | null>;
    findViewById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantView | null>;
    deleteById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null>;
    deleteExpiredMatching(criteria: ClinicalEvolutionGrantKeyCriteria, db?: TransactionClient): Promise<number>;
    findActiveMatching(criteria: ClinicalEvolutionGrantKeyCriteria, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null>;
    listGrants(filter: ListClinicalEvolutionGrantsFilter): Promise<ClinicalEvolutionGrantView[]>;
    hasActiveReadGrant(criteria: ActiveClinicalEvolutionGrantMatchCriteria): Promise<boolean>;
    findActiveAuthorAndDepartmentIds(filter: ActiveClinicalEvolutionGrantTargetFilter): Promise<{ authorIds: string[]; departmentIds: string[] }>;
    buildActiveGrantSqlCondition(criteria: ActiveClinicalEvolutionGrantMatchCriteria): SQL;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function composeName(first: string | null | undefined, last: string | null | undefined, fallback: string): string {
    const joined = [first, last].filter(Boolean).join(' ').trim();
    return joined || fallback;
}

export class DrizzlePatientClinicalEvolutionGrantsRepository implements IPatientClinicalEvolutionGrantsRepository {
    constructor(private readonly db: DatabaseType) {}

    private baseViewSelect(executor: DatabaseType | TransactionClient = this.db) {
        const granteeUsers = alias(users, 'grant_grantee_users');
        const targetAuthorUsers = alias(users, 'grant_target_author_users');
        const grantorUsers = alias(users, 'grant_granted_by_users');

        return {
            granteeUsers,
            targetAuthorUsers,
            grantorUsers,
            query: executor
                .select({
                    grant: clinicalEvolutionAccessGrants,
                    granteeFirstName: granteeUsers.firstName,
                    granteeLastName: granteeUsers.lastName,
                    granteeEmail: granteeUsers.email,
                    patientFullName: patients.fullName,
                    patientSocialName: patients.socialName,
                    targetAuthorFirstName: targetAuthorUsers.firstName,
                    targetAuthorLastName: targetAuthorUsers.lastName,
                    targetAuthorEmail: targetAuthorUsers.email,
                    targetDepartmentName: departments.name,
                    grantedByFirstName: grantorUsers.firstName,
                    grantedByLastName: grantorUsers.lastName,
                    grantedByEmail: grantorUsers.email,
                })
                .from(clinicalEvolutionAccessGrants)
                .innerJoin(granteeUsers, eq(clinicalEvolutionAccessGrants.granteeUserId, granteeUsers.id))
                .leftJoin(patients, eq(clinicalEvolutionAccessGrants.patientId, patients.id))
                .leftJoin(targetAuthorUsers, eq(clinicalEvolutionAccessGrants.targetAuthorId, targetAuthorUsers.id))
                .leftJoin(departments, eq(clinicalEvolutionAccessGrants.targetDepartmentId, departments.id))
                .leftJoin(grantorUsers, eq(clinicalEvolutionAccessGrants.grantedById, grantorUsers.id)),
        };
    }

    private mapViewRow(row: {
        grant: ClinicalEvolutionGrantRecord;
        granteeFirstName: string | null;
        granteeLastName: string | null;
        granteeEmail: string;
        patientFullName: string | null;
        patientSocialName: string | null;
        targetAuthorFirstName: string | null;
        targetAuthorLastName: string | null;
        targetAuthorEmail: string | null;
        targetDepartmentName: string | null;
        grantedByFirstName: string | null;
        grantedByLastName: string | null;
        grantedByEmail: string | null;
    }): ClinicalEvolutionGrantView {
        return {
            id: row.grant.id,
            scopeType: row.grant.patientId ? 'patient' : 'global',
            targetType: row.grant.targetType,
            grantee: {
                id: row.grant.granteeUserId,
                name: composeName(row.granteeFirstName, row.granteeLastName, row.granteeEmail),
            },
            patient: row.grant.patientId
                ? {
                      id: row.grant.patientId,
                      displayName: (row.patientSocialName ?? '').trim() || (row.patientFullName ?? '').trim() || 'Paciente',
                  }
                : null,
            targetAuthor:
                row.grant.targetType === 'author' && row.grant.targetAuthorId
                    ? {
                          id: row.grant.targetAuthorId,
                          name: composeName(row.targetAuthorFirstName, row.targetAuthorLastName, row.targetAuthorEmail ?? 'Profissional'),
                      }
                    : null,
            targetDepartment:
                row.grant.targetType === 'department' && row.grant.targetDepartmentId
                    ? {
                          id: row.grant.targetDepartmentId,
                          name: row.targetDepartmentName ?? 'Departamento',
                      }
                    : null,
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

    async create(data: CreateClinicalEvolutionGrantPersistenceInput, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(clinicalEvolutionAccessGrants).values(data).returning();
        return created;
    }

    async findById(id: string): Promise<ClinicalEvolutionGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [found] = await this.db.select().from(clinicalEvolutionAccessGrants).where(eq(clinicalEvolutionAccessGrants.id, id));
        return found ?? null;
    }

    async findViewById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantView | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const { query } = this.baseViewSelect(db || this.db);
        const [row] = await query.where(eq(clinicalEvolutionAccessGrants.id, id)).limit(1);
        return row ? this.mapViewRow(row) : null;
    }

    async deleteById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [deleted] = await executor.delete(clinicalEvolutionAccessGrants).where(eq(clinicalEvolutionAccessGrants.id, id)).returning();
        return deleted ?? null;
    }

    private buildKeyMatchConditions(criteria: ClinicalEvolutionGrantKeyCriteria): SQL[] {
        const conditions: SQL[] = [
            eq(clinicalEvolutionAccessGrants.granteeUserId, criteria.granteeUserId),
            eq(clinicalEvolutionAccessGrants.targetType, criteria.targetType),
            criteria.patientId ? eq(clinicalEvolutionAccessGrants.patientId, criteria.patientId) : isNull(clinicalEvolutionAccessGrants.patientId),
        ];
        if (criteria.targetType === 'author' && criteria.targetAuthorId) {
            conditions.push(eq(clinicalEvolutionAccessGrants.targetAuthorId, criteria.targetAuthorId));
        }
        if (criteria.targetType === 'department' && criteria.targetDepartmentId) {
            conditions.push(eq(clinicalEvolutionAccessGrants.targetDepartmentId, criteria.targetDepartmentId));
        }
        return conditions;
    }

    async deleteExpiredMatching(criteria: ClinicalEvolutionGrantKeyCriteria, db?: TransactionClient): Promise<number> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const deleted = await executor
            .delete(clinicalEvolutionAccessGrants)
            .where(and(...this.buildKeyMatchConditions(criteria), isNotNull(clinicalEvolutionAccessGrants.expiresAt), lte(clinicalEvolutionAccessGrants.expiresAt, refDate)))
            .returning({ id: clinicalEvolutionAccessGrants.id });
        return deleted.length;
    }

    async findActiveMatching(criteria: ClinicalEvolutionGrantKeyCriteria, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null> {
        const refDate = criteria.asOf ?? new Date();
        const executor = db || this.db;
        const [found] = await executor
            .select()
            .from(clinicalEvolutionAccessGrants)
            .where(and(...this.buildKeyMatchConditions(criteria), or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate))))
            .limit(1);
        return found ?? null;
    }

    buildActiveGrantSqlCondition(criteria: ActiveClinicalEvolutionGrantMatchCriteria): SQL {
        const refDate = criteria.asOf ?? new Date();
        const notExpired = or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate))!;
        const patientScopeMatch = or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, criteria.patientId))!;

        const targetMatches: SQL[] = [];
        if (criteria.authorId && UUID_REGEX.test(criteria.authorId)) {
            targetMatches.push(and(eq(clinicalEvolutionAccessGrants.targetType, 'author'), eq(clinicalEvolutionAccessGrants.targetAuthorId, criteria.authorId))!);
        }
        if (criteria.departmentId && UUID_REGEX.test(criteria.departmentId)) {
            targetMatches.push(and(eq(clinicalEvolutionAccessGrants.targetType, 'department'), eq(clinicalEvolutionAccessGrants.targetDepartmentId, criteria.departmentId))!);
        }

        if (targetMatches.length === 0) {
            return sql`false`;
        }

        return and(eq(clinicalEvolutionAccessGrants.granteeUserId, criteria.granteeUserId), notExpired, patientScopeMatch, or(...targetMatches)!)!;
    }

    async hasActiveReadGrant(criteria: ActiveClinicalEvolutionGrantMatchCriteria): Promise<boolean> {
        if (!UUID_REGEX.test(criteria.granteeUserId) || !UUID_REGEX.test(criteria.patientId)) {
            return false;
        }
        if (!criteria.authorId && !criteria.departmentId) {
            return false;
        }

        const condition = this.buildActiveGrantSqlCondition(criteria);

        const [row] = await this.db.select({ id: clinicalEvolutionAccessGrants.id }).from(clinicalEvolutionAccessGrants).where(condition).limit(1);

        return Boolean(row);
    }

    async findActiveAuthorAndDepartmentIds(filter: ActiveClinicalEvolutionGrantTargetFilter): Promise<{ authorIds: string[]; departmentIds: string[] }> {
        if (!UUID_REGEX.test(filter.granteeUserId) || !UUID_REGEX.test(filter.patientId)) {
            return { authorIds: [], departmentIds: [] };
        }
        const refDate = filter.asOf ?? new Date();
        const rows = await this.db
            .select({
                targetType: clinicalEvolutionAccessGrants.targetType,
                targetAuthorId: clinicalEvolutionAccessGrants.targetAuthorId,
                targetDepartmentId: clinicalEvolutionAccessGrants.targetDepartmentId,
            })
            .from(clinicalEvolutionAccessGrants)
            .where(
                and(
                    eq(clinicalEvolutionAccessGrants.granteeUserId, filter.granteeUserId),
                    or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate)),
                    or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, filter.patientId)),
                ),
            );

        const authorIds = new Set<string>();
        const departmentIds = new Set<string>();
        for (const row of rows) {
            if (row.targetType === 'author' && row.targetAuthorId) {
                authorIds.add(row.targetAuthorId);
            } else if (row.targetType === 'department' && row.targetDepartmentId) {
                departmentIds.add(row.targetDepartmentId);
            }
        }
        return {
            authorIds: [...authorIds],
            departmentIds: [...departmentIds],
        };
    }

    async listGrants(filter: ListClinicalEvolutionGrantsFilter): Promise<ClinicalEvolutionGrantView[]> {
        if (filter.granteeUserId && !UUID_REGEX.test(filter.granteeUserId)) {
            return [];
        }
        if (filter.patientId && !UUID_REGEX.test(filter.patientId)) {
            return [];
        }
        const { query } = this.baseViewSelect();
        const conditions: SQL[] = [];
        if (filter.granteeUserId) {
            conditions.push(eq(clinicalEvolutionAccessGrants.granteeUserId, filter.granteeUserId));
        }
        if (filter.patientId) {
            conditions.push(or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, filter.patientId))!);
        }
        if (!filter.includeExpired) {
            const refDate = filter.asOf ?? new Date();
            conditions.push(or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate))!);
        }

        const boundedLimit = Math.max(1, Math.min(filter.limit ?? 100, 200));
        const rows = await query
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(clinicalEvolutionAccessGrants.createdAt), desc(clinicalEvolutionAccessGrants.id))
            .limit(boundedLimit);

        return rows.map((row) => this.mapViewRow(row));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
