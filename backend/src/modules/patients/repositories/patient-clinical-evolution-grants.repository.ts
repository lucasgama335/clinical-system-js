import { DatabaseType, TransactionClient } from '@/database';
import { clinicalEvolutionAccessGrants, departments, patients, users } from '@/database/schema';
import { and, desc, eq, gt, isNull, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ClinicalEvolutionGrantRecord, ClinicalEvolutionGrantView, CreateClinicalEvolutionGrantPersistenceInput } from '../types/patient-clinical-evolution-grants.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface IPatientClinicalEvolutionGrantsRepository {
    create(data: CreateClinicalEvolutionGrantPersistenceInput, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord>;
    findById(id: string): Promise<ClinicalEvolutionGrantRecord | null>;
    deleteById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null>;
    listGrants(options: { granteeUserId?: string; patientId?: string; includeExpired: boolean; asOf?: Date }): Promise<ClinicalEvolutionGrantView[]>;
    hasActiveReadGrant(options: { granteeUserId: string; patientId: string; authorId: string | null; departmentId: string | null; asOf?: Date }): Promise<boolean>;
    findActiveAuthorAndDepartmentIds(options: { granteeUserId: string; patientId: string; asOf?: Date }): Promise<{ authorIds: string[]; departmentIds: string[] }>;
    buildActiveGrantSqlCondition(options: {
        granteeUserIdColumn: typeof clinicalEvolutionAccessGrants.granteeUserId;
        patientIdColumn: typeof clinicalEvolutionAccessGrants.patientId;
        targetTypeColumn: typeof clinicalEvolutionAccessGrants.targetType;
        targetAuthorIdColumn: typeof clinicalEvolutionAccessGrants.targetAuthorId;
        targetDepartmentIdColumn: typeof clinicalEvolutionAccessGrants.targetDepartmentId;
        expiresAtColumn: typeof clinicalEvolutionAccessGrants.expiresAt;
        granteeUserId: string;
        patientId: string;
        authorId: string | null;
        departmentId: string | null;
        asOf?: Date;
    }): SQL;
}

function composeName(first: string | null | undefined, last: string | null | undefined, fallback: string): string {
    const joined = [first, last].filter(Boolean).join(' ').trim();
    return joined || fallback;
}

export class DrizzlePatientClinicalEvolutionGrantsRepository implements IPatientClinicalEvolutionGrantsRepository {
    constructor(private readonly db: DatabaseType) {}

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

    async deleteById(id: string, db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [deleted] = await executor.delete(clinicalEvolutionAccessGrants).where(eq(clinicalEvolutionAccessGrants.id, id)).returning();
        return deleted ?? null;
    }

    buildActiveGrantSqlCondition(options: {
        granteeUserIdColumn: typeof clinicalEvolutionAccessGrants.granteeUserId;
        patientIdColumn: typeof clinicalEvolutionAccessGrants.patientId;
        targetTypeColumn: typeof clinicalEvolutionAccessGrants.targetType;
        targetAuthorIdColumn: typeof clinicalEvolutionAccessGrants.targetAuthorId;
        targetDepartmentIdColumn: typeof clinicalEvolutionAccessGrants.targetDepartmentId;
        expiresAtColumn: typeof clinicalEvolutionAccessGrants.expiresAt;
        granteeUserId: string;
        patientId: string;
        authorId: string | null;
        departmentId: string | null;
        asOf?: Date;
    }): SQL {
        const refDate = options.asOf ?? new Date();
        const notExpired = or(isNull(options.expiresAtColumn), gt(options.expiresAtColumn, refDate))!;
        const patientScopeMatch = or(isNull(options.patientIdColumn), eq(options.patientIdColumn, options.patientId))!;

        const targetMatches: SQL[] = [];
        if (options.authorId) {
            targetMatches.push(and(eq(options.targetTypeColumn, 'author'), eq(options.targetAuthorIdColumn, options.authorId))!);
        }
        if (options.departmentId) {
            targetMatches.push(and(eq(options.targetTypeColumn, 'department'), eq(options.targetDepartmentIdColumn, options.departmentId))!);
        }

        if (targetMatches.length === 0) {
            return sql`false`;
        }

        return and(eq(options.granteeUserIdColumn, options.granteeUserId), notExpired, patientScopeMatch, or(...targetMatches)!)!;
    }

    async hasActiveReadGrant(options: { granteeUserId: string; patientId: string; authorId: string | null; departmentId: string | null; asOf?: Date }): Promise<boolean> {
        if (!UUID_REGEX.test(options.granteeUserId) || !UUID_REGEX.test(options.patientId)) {
            return false;
        }
        if (!options.authorId && !options.departmentId) {
            return false;
        }

        const condition = this.buildActiveGrantSqlCondition({
            granteeUserIdColumn: clinicalEvolutionAccessGrants.granteeUserId,
            patientIdColumn: clinicalEvolutionAccessGrants.patientId,
            targetTypeColumn: clinicalEvolutionAccessGrants.targetType,
            targetAuthorIdColumn: clinicalEvolutionAccessGrants.targetAuthorId,
            targetDepartmentIdColumn: clinicalEvolutionAccessGrants.targetDepartmentId,
            expiresAtColumn: clinicalEvolutionAccessGrants.expiresAt,
            granteeUserId: options.granteeUserId,
            patientId: options.patientId,
            authorId: options.authorId,
            departmentId: options.departmentId,
            asOf: options.asOf,
        });

        const [row] = await this.db.select({ id: clinicalEvolutionAccessGrants.id }).from(clinicalEvolutionAccessGrants).where(condition).limit(1);

        return Boolean(row);
    }

    async findActiveAuthorAndDepartmentIds(options: { granteeUserId: string; patientId: string; asOf?: Date }): Promise<{ authorIds: string[]; departmentIds: string[] }> {
        if (!UUID_REGEX.test(options.granteeUserId) || !UUID_REGEX.test(options.patientId)) {
            return { authorIds: [], departmentIds: [] };
        }
        const refDate = options.asOf ?? new Date();
        const rows = await this.db
            .select({
                targetType: clinicalEvolutionAccessGrants.targetType,
                targetAuthorId: clinicalEvolutionAccessGrants.targetAuthorId,
                targetDepartmentId: clinicalEvolutionAccessGrants.targetDepartmentId,
            })
            .from(clinicalEvolutionAccessGrants)
            .where(
                and(
                    eq(clinicalEvolutionAccessGrants.granteeUserId, options.granteeUserId),
                    or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate)),
                    or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, options.patientId)),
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

    async listGrants(options: { granteeUserId?: string; patientId?: string; includeExpired: boolean; asOf?: Date }): Promise<ClinicalEvolutionGrantView[]> {
        const granteeUsers = alias(users, 'grant_grantee_users');
        const targetAuthorUsers = alias(users, 'grant_target_author_users');
        const grantorUsers = alias(users, 'grant_granted_by_users');

        const conditions: SQL[] = [];
        if (options.granteeUserId) {
            conditions.push(eq(clinicalEvolutionAccessGrants.granteeUserId, options.granteeUserId));
        }
        if (options.patientId) {
            conditions.push(or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, options.patientId))!);
        }
        if (!options.includeExpired) {
            const refDate = options.asOf ?? new Date();
            conditions.push(or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, refDate))!);
        }

        const rows = await this.db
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
            .leftJoin(grantorUsers, eq(clinicalEvolutionAccessGrants.grantedById, grantorUsers.id))
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(clinicalEvolutionAccessGrants.createdAt), desc(clinicalEvolutionAccessGrants.id));

        return rows.map((row) => ({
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
        }));
    }
}
