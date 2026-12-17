import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import {
    clinicalServiceDepartments,
    clinicalServiceProfessionals,
    clinicalServices,
    departments,
    userDepartments,
    users,
} from '@/database/schema';
import { and, asc, count, eq, exists, ilike, inArray, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import type {
    ClinicalServiceView,
    ClinicalServicesListFilters,
    CreateClinicalServiceInput,
    ScopedLinkItem,
    UpdateClinicalServiceInput,
} from '../types/financial-settings.types';

export interface IClinicalServicesRepository {
    findMany(filters: ClinicalServicesListFilters): Promise<{ services: ClinicalServiceView[]; total: number }>;
    findById(id: string): Promise<ClinicalServiceView | null>;
    findByName(name: string, excludeId?: string): Promise<{ id: string; name: string } | null>;
    departmentExists(departmentId: string): Promise<boolean>;
    departmentsExist(departmentIds: string[]): Promise<boolean>;
    professionalsExist(professionalIds: string[]): Promise<boolean>;
    create(
        data: Omit<CreateClinicalServiceInput, 'departmentId'> & {
            departmentIds: string[];
            professionalIds: string[];
            createdById: string;
        },
        db?: TransactionClient,
    ): Promise<ClinicalServiceView>;
    update(
        id: string,
        data: Omit<UpdateClinicalServiceInput, 'expectedUpdatedAt' | 'departmentId'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            updatedById: string;
        },
        db?: TransactionClient,
    ): Promise<ClinicalServiceView | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

const CLINICAL_SERVICE_BASE_SELECT = {
    id: clinicalServices.id,
    name: clinicalServices.name,
    category: clinicalServices.category,
    departmentId: clinicalServices.departmentId,
    departmentName: departments.name,
    defaultDurationMinutes: clinicalServices.defaultDurationMinutes,
    cashPriceCents: clinicalServices.cashPriceCents,
    installmentPriceCents: clinicalServices.installmentPriceCents,
    defaultMaterialCostCents: clinicalServices.defaultMaterialCostCents,
    isActive: clinicalServices.isActive,
    notes: clinicalServices.notes,
    createdAt: clinicalServices.createdAt,
    updatedAt: clinicalServices.updatedAt,
};

type ClinicalServiceBaseRow = {
    id: string;
    name: string;
    category: ClinicalServiceView['category'];
    departmentId: string | null;
    departmentName: string | null;
    defaultDurationMinutes: number | null;
    cashPriceCents: number;
    installmentPriceCents: number;
    defaultMaterialCostCents: number;
    isActive: boolean;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
};

export class DrizzleClinicalServicesRepository implements IClinicalServicesRepository {
    constructor(private readonly db: DatabaseType) {}

    private async hydrateLinks(
        rows: ClinicalServiceBaseRow[],
        db: DatabaseType | TransactionClient = this.db,
    ): Promise<ClinicalServiceView[]> {
        if (rows.length === 0) return [];

        const serviceIds = rows.map((row) => row.id);
        const [deptLinks, profLinks] = await Promise.all([
            db
                .select({
                    serviceId: clinicalServiceDepartments.serviceId,
                    id: departments.id,
                    name: departments.name,
                })
                .from(clinicalServiceDepartments)
                .innerJoin(departments, eq(clinicalServiceDepartments.departmentId, departments.id))
                .where(inArray(clinicalServiceDepartments.serviceId, serviceIds))
                .orderBy(asc(departments.name)),
            db
                .select({
                    serviceId: clinicalServiceProfessionals.serviceId,
                    id: users.id,
                    firstName: users.firstName,
                    lastName: users.lastName,
                })
                .from(clinicalServiceProfessionals)
                .innerJoin(users, eq(clinicalServiceProfessionals.professionalId, users.id))
                .where(inArray(clinicalServiceProfessionals.serviceId, serviceIds))
                .orderBy(asc(users.firstName), asc(users.lastName)),
        ]);

        const deptMap = new Map<string, ScopedLinkItem[]>();
        for (const link of deptLinks) {
            const list = deptMap.get(link.serviceId) ?? [];
            list.push({ id: link.id, name: link.name });
            deptMap.set(link.serviceId, list);
        }

        const profMap = new Map<string, ScopedLinkItem[]>();
        for (const link of profLinks) {
            const list = profMap.get(link.serviceId) ?? [];
            list.push({ id: link.id, name: `${link.firstName} ${link.lastName}`.trim() });
            profMap.set(link.serviceId, list);
        }

        return rows.map((row) => {
            const linkedDepartments = deptMap.get(row.id) ?? (
                row.departmentId && row.departmentName
                    ? [{ id: row.departmentId, name: row.departmentName }]
                    : []
            );
            const primaryDept = linkedDepartments[0] ?? null;

            return {
                id: row.id,
                name: row.name,
                category: row.category,
                departmentId: primaryDept ? primaryDept.id : row.departmentId,
                departmentName: primaryDept ? primaryDept.name : row.departmentName,
                departments: linkedDepartments,
                professionals: profMap.get(row.id) ?? [],
                defaultDurationMinutes: row.defaultDurationMinutes,
                cashPriceCents: row.cashPriceCents,
                installmentPriceCents: row.installmentPriceCents,
                defaultMaterialCostCents: row.defaultMaterialCostCents,
                isActive: row.isActive,
                notes: row.notes,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
            };
        });
    }

    async findMany(filters: ClinicalServicesListFilters): Promise<{ services: ClinicalServiceView[]; total: number }> {
        const conditions: SQL[] = [];

        if (filters.search) {
            conditions.push(ilike(clinicalServices.name, `%${escapeLikePattern(filters.search)}%`));
        }
        if (filters.category) {
            conditions.push(eq(clinicalServices.category, filters.category));
        }
        if (filters.departmentId) {
            conditions.push(
                exists(
                    this.db
                        .select({ id: clinicalServiceDepartments.id })
                        .from(clinicalServiceDepartments)
                        .where(
                            and(
                                eq(clinicalServiceDepartments.serviceId, clinicalServices.id),
                                eq(clinicalServiceDepartments.departmentId, filters.departmentId),
                            ),
                        ),
                ),
            );
        }
        if (filters.professionalId) {
            conditions.push(
                exists(
                    this.db
                        .select({ id: clinicalServiceProfessionals.id })
                        .from(clinicalServiceProfessionals)
                        .where(
                            and(
                                eq(clinicalServiceProfessionals.serviceId, clinicalServices.id),
                                eq(clinicalServiceProfessionals.professionalId, filters.professionalId),
                            ),
                        ),
                ),
            );
        }
        if (filters.forProfessionalId || filters.forDepartmentId) {
            const unlinkedClause = and(
                notExists(
                    this.db
                        .select({ id: clinicalServiceDepartments.id })
                        .from(clinicalServiceDepartments)
                        .where(eq(clinicalServiceDepartments.serviceId, clinicalServices.id)),
                ),
                notExists(
                    this.db
                        .select({ id: clinicalServiceProfessionals.id })
                        .from(clinicalServiceProfessionals)
                        .where(eq(clinicalServiceProfessionals.serviceId, clinicalServices.id)),
                ),
            );

            const scopeBranches: SQL[] = [];
            if (unlinkedClause) {
                scopeBranches.push(unlinkedClause);
            }
            if (filters.forProfessionalId) {
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: clinicalServiceProfessionals.id })
                            .from(clinicalServiceProfessionals)
                            .where(
                                and(
                                    eq(clinicalServiceProfessionals.serviceId, clinicalServices.id),
                                    eq(clinicalServiceProfessionals.professionalId, filters.forProfessionalId),
                                ),
                            ),
                    ),
                );
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: clinicalServiceDepartments.id })
                            .from(clinicalServiceDepartments)
                            .innerJoin(
                                userDepartments,
                                eq(clinicalServiceDepartments.departmentId, userDepartments.departmentId),
                            )
                            .where(
                                and(
                                    eq(clinicalServiceDepartments.serviceId, clinicalServices.id),
                                    eq(userDepartments.userId, filters.forProfessionalId),
                                ),
                            ),
                    ),
                );
            }
            if (filters.forDepartmentId) {
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: clinicalServiceDepartments.id })
                            .from(clinicalServiceDepartments)
                            .where(
                                and(
                                    eq(clinicalServiceDepartments.serviceId, clinicalServices.id),
                                    eq(clinicalServiceDepartments.departmentId, filters.forDepartmentId),
                                ),
                            ),
                    ),
                );
            }

            const scopeCondition = or(...scopeBranches);
            if (scopeCondition) {
                conditions.push(scopeCondition);
            }
        }
        if (filters.isActive !== undefined) {
            conditions.push(eq(clinicalServices.isActive, filters.isActive));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (filters.page - 1) * filters.limit;

        const [rows, totalRows] = await Promise.all([
            this.db
                .select(CLINICAL_SERVICE_BASE_SELECT)
                .from(clinicalServices)
                .leftJoin(departments, eq(clinicalServices.departmentId, departments.id))
                .where(whereClause)
                .orderBy(asc(clinicalServices.name), asc(clinicalServices.id))
                .limit(filters.limit)
                .offset(offset),
            this.db
                .select({ total: count() })
                .from(clinicalServices)
                .where(whereClause),
        ]);

        return {
            services: await this.hydrateLinks(rows),
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findById(id: string, db: DatabaseType | TransactionClient = this.db): Promise<ClinicalServiceView | null> {
        const [row] = await db
            .select(CLINICAL_SERVICE_BASE_SELECT)
            .from(clinicalServices)
            .leftJoin(departments, eq(clinicalServices.departmentId, departments.id))
            .where(eq(clinicalServices.id, id))
            .limit(1);

        if (!row) return null;
        const [hydrated] = await this.hydrateLinks([row], db);
        return hydrated ?? null;
    }

    async findByName(name: string, excludeId?: string): Promise<{ id: string; name: string } | null> {
        const nameMatch = sql`lower(${clinicalServices.name}) = lower(${name})`;
        const whereClause = excludeId ? and(nameMatch, ne(clinicalServices.id, excludeId)) : nameMatch;

        const [row] = await this.db
            .select({ id: clinicalServices.id, name: clinicalServices.name })
            .from(clinicalServices)
            .where(whereClause)
            .limit(1);

        return row ?? null;
    }

    async departmentExists(departmentId: string): Promise<boolean> {
        const [row] = await this.db
            .select({ id: departments.id })
            .from(departments)
            .where(eq(departments.id, departmentId))
            .limit(1);

        return Boolean(row);
    }

    async departmentsExist(departmentIds: string[]): Promise<boolean> {
        if (departmentIds.length === 0) return true;
        const uniqueIds = [...new Set(departmentIds)];
        const found = await this.db
            .select({ id: departments.id })
            .from(departments)
            .where(inArray(departments.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async professionalsExist(professionalIds: string[]): Promise<boolean> {
        if (professionalIds.length === 0) return true;
        const uniqueIds = [...new Set(professionalIds)];
        const found = await this.db
            .select({ id: users.id })
            .from(users)
            .where(inArray(users.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async create(
        data: Omit<CreateClinicalServiceInput, 'departmentId'> & {
            departmentIds: string[];
            professionalIds: string[];
            createdById: string;
        },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<ClinicalServiceView> {
        const primaryDepartmentId = data.departmentIds[0] ?? null;

        const [inserted] = await db
            .insert(clinicalServices)
            .values({
                name: data.name,
                category: data.category,
                departmentId: primaryDepartmentId,
                defaultDurationMinutes: data.defaultDurationMinutes ?? null,
                cashPriceCents: data.cashPriceCents,
                installmentPriceCents: data.installmentPriceCents,
                defaultMaterialCostCents: data.defaultMaterialCostCents ?? 0,
                isActive: data.isActive ?? true,
                notes: data.notes ?? null,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning({ id: clinicalServices.id });

        if (data.departmentIds.length > 0) {
            await db.insert(clinicalServiceDepartments).values(
                data.departmentIds.map((departmentId) => ({
                    serviceId: inserted.id,
                    departmentId,
                })),
            );
        }

        if (data.professionalIds.length > 0) {
            await db.insert(clinicalServiceProfessionals).values(
                data.professionalIds.map((professionalId) => ({
                    serviceId: inserted.id,
                    professionalId,
                })),
            );
        }

        const created = await this.findById(inserted.id, db);
        if (!created) {
            throw new Error('Falha ao recarregar serviço clínico recém-criado.');
        }
        return created;
    }

    async update(
        id: string,
        data: Omit<UpdateClinicalServiceInput, 'expectedUpdatedAt' | 'departmentId'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            updatedById: string;
        },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<ClinicalServiceView | null> {
        const [updated] = await db
            .update(clinicalServices)
            .set({
                ...(data.name !== undefined ? { name: data.name } : {}),
                ...(data.category !== undefined ? { category: data.category } : {}),
                ...(data.departmentIds !== undefined ? { departmentId: data.departmentIds[0] ?? null } : {}),
                ...(data.defaultDurationMinutes !== undefined ? { defaultDurationMinutes: data.defaultDurationMinutes } : {}),
                ...(data.cashPriceCents !== undefined ? { cashPriceCents: data.cashPriceCents } : {}),
                ...(data.installmentPriceCents !== undefined ? { installmentPriceCents: data.installmentPriceCents } : {}),
                ...(data.defaultMaterialCostCents !== undefined ? { defaultMaterialCostCents: data.defaultMaterialCostCents } : {}),
                ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
                ...(data.notes !== undefined ? { notes: data.notes } : {}),
                updatedById: data.updatedById,
                updatedAt: new Date(),
            })
            .where(eq(clinicalServices.id, id))
            .returning({ id: clinicalServices.id });

        if (!updated) {
            return null;
        }

        if (data.departmentIds !== undefined) {
            await db.delete(clinicalServiceDepartments).where(eq(clinicalServiceDepartments.serviceId, id));
            if (data.departmentIds.length > 0) {
                await db.insert(clinicalServiceDepartments).values(
                    data.departmentIds.map((departmentId) => ({
                        serviceId: id,
                        departmentId,
                    })),
                );
            }
        }

        if (data.professionalIds !== undefined) {
            await db.delete(clinicalServiceProfessionals).where(eq(clinicalServiceProfessionals.serviceId, id));
            if (data.professionalIds.length > 0) {
                await db.insert(clinicalServiceProfessionals).values(
                    data.professionalIds.map((professionalId) => ({
                        serviceId: id,
                        professionalId,
                    })),
                );
            }
        }

        return this.findById(updated.id, db);
    }

    async delete(id: string, db: TransactionClient = this.db as unknown as TransactionClient): Promise<void> {
        await db.delete(clinicalServices).where(eq(clinicalServices.id, id));
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
