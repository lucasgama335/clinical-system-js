import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { clinicalServices, departments, professionalCommissionRules, professionalServiceCommissions, userDepartments, users } from '@/database/schema';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import {
    DEFAULT_PROFESSIONAL_COMMISSION_BASE,
    DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
} from '../domain/professional-commission-defaults';
import type {
    ProfessionalCommissionSummaryView,
    ProfessionalCommissionsListFilters,
    ProfessionalCommissionView,
    UpsertProfessionalCommissionInput,
} from '../types/financial-settings.types';

export interface IProfessionalCommissionsRepository {
    findAll(professionalIdFilter?: string): Promise<ProfessionalCommissionView[]>;
    findPaginated(filters: ProfessionalCommissionsListFilters): Promise<{ commissions: ProfessionalCommissionView[]; total: number }>;
    findByProfessionalId(professionalId: string, db?: DatabaseType | TransactionClient): Promise<ProfessionalCommissionView | null>;
    professionalExists(professionalId: string): Promise<boolean>;
    ensureDefaultCommissionRule(professionalId: string, db?: TransactionClient): Promise<void>;
    checkServicesExist(serviceIds: string[]): Promise<boolean>;
    upsert(professionalId: string, data: UpsertProfessionalCommissionInput & { updatedById: string }, db?: TransactionClient): Promise<ProfessionalCommissionView>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleProfessionalCommissionsRepository implements IProfessionalCommissionsRepository {
    constructor(private readonly db: DatabaseType) {}

    private async hydrateProfessionals(
        professionalRows: {
            id: string;
            firstName: string;
            lastName: string;
            email: string;
            isActive: boolean;
            professionalCouncilType: string | null;
            professionalCouncilState: string | null;
            professionalCouncilNumber: string | null;
        }[],
        db: DatabaseType | TransactionClient = this.db,
    ): Promise<ProfessionalCommissionView[]> {
        if (professionalRows.length === 0) return [];

        const professionalIds = professionalRows.map((p) => p.id);

        const [deptRows, ruleRows, exceptionRows] = await Promise.all([
            db
                .select({
                    userId: userDepartments.userId,
                    departmentId: departments.id,
                    departmentName: departments.name,
                })
                .from(userDepartments)
                .innerJoin(departments, eq(userDepartments.departmentId, departments.id))
                .where(inArray(userDepartments.userId, professionalIds))
                .orderBy(asc(departments.name)),
            db
                .select({
                    id: professionalCommissionRules.id,
                    professionalId: professionalCommissionRules.professionalId,
                    defaultPercentageBps: professionalCommissionRules.defaultPercentageBps,
                    commissionBase: professionalCommissionRules.commissionBase,
                    updatedAt: professionalCommissionRules.updatedAt,
                })
                .from(professionalCommissionRules)
                .where(inArray(professionalCommissionRules.professionalId, professionalIds)),
            db
                .select({
                    id: professionalServiceCommissions.id,
                    professionalId: professionalServiceCommissions.professionalId,
                    serviceId: professionalServiceCommissions.serviceId,
                    serviceName: clinicalServices.name,
                    serviceCategory: clinicalServices.category,
                    percentageBps: professionalServiceCommissions.percentageBps,
                })
                .from(professionalServiceCommissions)
                .innerJoin(clinicalServices, eq(professionalServiceCommissions.serviceId, clinicalServices.id))
                .where(inArray(professionalServiceCommissions.professionalId, professionalIds))
                .orderBy(asc(clinicalServices.name)),
        ]);

        const deptMap = new Map<string, { id: string; name: string }[]>();
        for (const row of deptRows) {
            const list = deptMap.get(row.userId) ?? [];
            list.push({ id: row.departmentId, name: row.departmentName });
            deptMap.set(row.userId, list);
        }

        const ruleMap = new Map<string, ProfessionalCommissionView['rule']>();
        for (const row of ruleRows) {
            ruleMap.set(row.professionalId, {
                id: row.id,
                defaultPercentageBps: row.defaultPercentageBps,
                commissionBase: row.commissionBase,
                updatedAt: row.updatedAt,
            });
        }

        const excMap = new Map<string, ProfessionalCommissionView['serviceExceptions']>();
        for (const row of exceptionRows) {
            const list = excMap.get(row.professionalId) ?? [];
            list.push({
                id: row.id,
                serviceId: row.serviceId,
                serviceName: row.serviceName,
                serviceCategory: row.serviceCategory,
                percentageBps: row.percentageBps,
            });
            excMap.set(row.professionalId, list);
        }

        return professionalRows.map((row) => {
            const professional: ProfessionalCommissionSummaryView = {
                id: row.id,
                name: `${row.firstName} ${row.lastName}`.trim(),
                email: row.email,
                isActive: row.isActive,
                professionalCouncilType: row.professionalCouncilType,
                professionalCouncilState: row.professionalCouncilState,
                professionalCouncilNumber: row.professionalCouncilNumber,
                departments: deptMap.get(row.id) ?? [],
            };

            return {
                professional,
                // Usuários ativos sem regra persistida assumem a configuração padrão (70% / líquido).
                rule:
                    ruleMap.get(row.id) ??
                    (row.isActive
                        ? {
                              id: `default-${row.id}`,
                              defaultPercentageBps: DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
                              commissionBase: DEFAULT_PROFESSIONAL_COMMISSION_BASE,
                              updatedAt: new Date(0),
                          }
                        : null),
                serviceExceptions: excMap.get(row.id) ?? [],
            };
        });
    }

    async findAll(professionalIdFilter?: string): Promise<ProfessionalCommissionView[]> {
        const rows = await this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
                isActive: users.isActive,
                professionalCouncilType: users.professionalCouncilType,
                professionalCouncilState: users.professionalCouncilState,
                professionalCouncilNumber: users.professionalCouncilNumber,
            })
            .from(users)
            .where(professionalIdFilter ? eq(users.id, professionalIdFilter) : undefined)
            .orderBy(asc(users.firstName), asc(users.lastName));

        const hydrated = await this.hydrateProfessionals(rows);
        if (professionalIdFilter) {
            return hydrated;
        }
        return hydrated.filter((item) => item.professional.isActive || item.rule !== null);
    }

    async findPaginated(filters: ProfessionalCommissionsListFilters): Promise<{ commissions: ProfessionalCommissionView[]; total: number }> {
        const conditions = [
            filters.professionalId
                ? eq(users.id, filters.professionalId)
                : sql`(${users.isActive} = true OR EXISTS (SELECT 1 FROM ${professionalCommissionRules} pcr WHERE pcr.professional_id = ${users.id}))`,
        ];
        if (filters.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(sql`(${users.firstName} ILIKE ${pattern} OR ${users.lastName} ILIKE ${pattern} OR ${users.email} ILIKE ${pattern} OR concat(${users.firstName}, ' ', ${users.lastName}) ILIKE ${pattern} OR EXISTS (SELECT 1 FROM ${userDepartments} ud INNER JOIN ${departments} d ON d.id = ud.department_id WHERE ud.user_id = ${users.id} AND d.name ILIKE ${pattern}))`);
        }
        const whereClause = and(...conditions);
        const offset = (filters.page - 1) * filters.limit;

        const [rows, totalRows] = await Promise.all([
            this.db
                .select({
                    id: users.id,
                    firstName: users.firstName,
                    lastName: users.lastName,
                    email: users.email,
                    isActive: users.isActive,
                    professionalCouncilType: users.professionalCouncilType,
                    professionalCouncilState: users.professionalCouncilState,
                    professionalCouncilNumber: users.professionalCouncilNumber,
                })
                .from(users)
                .where(whereClause)
                .orderBy(asc(users.firstName), asc(users.lastName), asc(users.id))
                .limit(filters.limit)
                .offset(offset),
            this.db.select({ total: count() }).from(users).where(whereClause),
        ]);

        return {
            commissions: await this.hydrateProfessionals(rows),
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findByProfessionalId(professionalId: string, db: DatabaseType | TransactionClient = this.db): Promise<ProfessionalCommissionView | null> {
        const [row] = await db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
                isActive: users.isActive,
                professionalCouncilType: users.professionalCouncilType,
                professionalCouncilState: users.professionalCouncilState,
                professionalCouncilNumber: users.professionalCouncilNumber,
            })
            .from(users)
            .where(eq(users.id, professionalId))
            .limit(1);

        if (!row) return null;
        const [hydrated] = await this.hydrateProfessionals([row], db);
        return hydrated ?? null;
    }

    async professionalExists(professionalId: string): Promise<boolean> {
        const [row] = await this.db.select({ id: users.id }).from(users).where(eq(users.id, professionalId)).limit(1);
        return Boolean(row);
    }

    async ensureDefaultCommissionRule(professionalId: string, db: TransactionClient = this.db as unknown as TransactionClient): Promise<void> {
        await db
            .insert(professionalCommissionRules)
            .values({
                professionalId,
                defaultPercentageBps: DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
                commissionBase: DEFAULT_PROFESSIONAL_COMMISSION_BASE,
            })
            .onConflictDoNothing({ target: professionalCommissionRules.professionalId });
    }

    async checkServicesExist(serviceIds: string[]): Promise<boolean> {
        if (serviceIds.length === 0) return true;
        const uniqueIds = [...new Set(serviceIds)];
        const found = await this.db.select({ id: clinicalServices.id }).from(clinicalServices).where(inArray(clinicalServices.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async upsert(
        professionalId: string,
        data: UpsertProfessionalCommissionInput & { updatedById: string },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<ProfessionalCommissionView> {
        const now = new Date();
        await db
            .insert(professionalCommissionRules)
            .values({
                professionalId,
                defaultPercentageBps: data.defaultPercentageBps,
                commissionBase: data.commissionBase,
                updatedById: data.updatedById,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: professionalCommissionRules.professionalId,
                set: {
                    defaultPercentageBps: data.defaultPercentageBps,
                    commissionBase: data.commissionBase,
                    updatedById: data.updatedById,
                    updatedAt: now,
                },
            });

        await db.delete(professionalServiceCommissions).where(eq(professionalServiceCommissions.professionalId, professionalId));

        if (data.serviceExceptions.length > 0) {
            await db.insert(professionalServiceCommissions).values(
                data.serviceExceptions.map((exc) => ({
                    professionalId,
                    serviceId: exc.serviceId,
                    percentageBps: exc.percentageBps,
                })),
            );
        }

        const updated = await this.findByProfessionalId(professionalId, db);
        if (!updated) {
            throw new Error('Falha ao recarregar regra de repasse do profissional.');
        }
        return updated;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
