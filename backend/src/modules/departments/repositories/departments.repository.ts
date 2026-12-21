import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { departmentPermissions, departments, permissions } from '@/database/schema';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, sql } from 'drizzle-orm';
import { CreateDepartmentDTO, Department, DepartmentsFilters, DepartmentsFindManyResponse, DepartmentWithPermissions, UpdateDepartmentDTO } from '../types/departments.types';

export interface DepartmentSummary {
    id: string;
    name: string;
}

export interface IDepartmentsRepository {
    findByName(name: string): Promise<Department | null>;
    findById(id: string, withPermissions: true): Promise<DepartmentWithPermissions | null>;
    findById(id: string, withPermissions?: false): Promise<Department | null>;
    findById(id: string, withPermissions?: boolean): Promise<Department | DepartmentWithPermissions | null>;
    findMany(page: number, limit: number, withPermissions: true, filters?: DepartmentsFilters): Promise<DepartmentsFindManyResponse<true>>;
    findMany(page: number, limit: number, withPermissions?: false, filters?: DepartmentsFilters): Promise<DepartmentsFindManyResponse<false>>;
    findMany(page: number, limit: number, withPermissions?: boolean, filters?: DepartmentsFilters): Promise<DepartmentsFindManyResponse<true> | DepartmentsFindManyResponse<false>>;
    listSummary(limit?: number): Promise<DepartmentSummary[]>;
    checkPermissionsExist(ids: string[]): Promise<boolean>;
    getPermissionCodesByIds(ids: string[]): Promise<string[]>;
    create(data: CreateDepartmentDTO, db?: TransactionClient): Promise<DepartmentWithPermissions>;
    update(id: string, data: UpdateDepartmentDTO, db?: TransactionClient): Promise<DepartmentWithPermissions | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleDepartmentsRepository implements IDepartmentsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findByName(name: string): Promise<Department | null> {
        const [result] = await this.db
            .select()
            .from(departments)
            .where(sql`lower(${departments.name}) = lower(${name})`);
        return result || null;
    }

    async findById(id: string, withPermissions: true): Promise<DepartmentWithPermissions | null>;
    async findById(id: string, withPermissions?: false): Promise<Department | null>;
    async findById(id: string, withPermissions: boolean = false): Promise<Department | DepartmentWithPermissions | null> {
        const [department] = await this.db.select().from(departments).where(eq(departments.id, id));
        if (!department) {
            return null;
        }
        if (!withPermissions) {
            return department;
        }
        const departmentPerms = await this.db
            .select({
                permission: permissions,
            })
            .from(departmentPermissions)
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(eq(departmentPermissions.departmentId, id));
        return {
            ...department,
            permissions: departmentPerms.map((p) => p.permission),
        };
    }

    async findMany(page: number, limit: number, withPermissions: true, filters?: DepartmentsFilters): Promise<DepartmentsFindManyResponse<true>>;
    async findMany(page: number, limit: number, withPermissions?: false, filters?: DepartmentsFilters): Promise<DepartmentsFindManyResponse<false>>;
    async findMany(
        page: number,
        limit: number,
        withPermissions?: boolean,
        filters?: DepartmentsFilters,
    ): Promise<DepartmentsFindManyResponse<true> | DepartmentsFindManyResponse<false>>;
    async findMany(
        page: number,
        limit: number,
        withPermissions: boolean = false,
        filters?: DepartmentsFilters,
    ): Promise<DepartmentsFindManyResponse<true> | DepartmentsFindManyResponse<false>> {
        const offset = (page - 1) * limit;
        const isWithPermissions = Boolean(withPermissions);
        const conditions = [];
        if (filters?.name) {
            conditions.push(ilike(departments.name, `%${escapeLikePattern(filters.name)}%`));
        }
        if (filters?.startDate) {
            conditions.push(gte(departments.createdAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(departments.createdAt, filters.endDate));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ count: count() }).from(departments).where(whereClause);
        const total = Number(countResult?.count ?? 0);
        if (total === 0 || offset >= total) {
            return {
                departments: [],
                total,
            };
        }
        const items = await this.db.select().from(departments).where(whereClause).orderBy(desc(departments.createdAt)).limit(limit).offset(offset);
        if (!isWithPermissions || items.length === 0) {
            return {
                departments: items,
                total,
            };
        }
        const departmentIds = items.map((dep) => dep.id);
        const allRelations = await this.db
            .select({
                departmentId: departmentPermissions.departmentId,
                permission: permissions,
            })
            .from(departmentPermissions)
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(inArray(departmentPermissions.departmentId, departmentIds));
        const permissionsMap = new Map<string, Permission[]>();
        for (const relation of allRelations) {
            const list = permissionsMap.get(relation.departmentId) || [];
            list.push(relation.permission);
            permissionsMap.set(relation.departmentId, list);
        }
        const departmentsWithPermissions: DepartmentWithPermissions[] = items.map((dep) => ({
            ...dep,
            permissions: permissionsMap.get(dep.id) || [],
        }));
        return {
            departments: departmentsWithPermissions,
            total,
        };
    }

    async listSummary(limit = 200): Promise<DepartmentSummary[]> {
        return this.db
            .select({
                id: departments.id,
                name: departments.name,
            })
            .from(departments)
            .orderBy(asc(departments.name))
            .limit(Math.max(1, Math.min(limit, 500)));
    }

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }
        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ id: permissions.id }).from(permissions).where(inArray(permissions.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async getPermissionCodesByIds(ids: string[]): Promise<string[]> {
        if (!ids || ids.length === 0) {
            return [];
        }
        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ code: permissions.code }).from(permissions).where(inArray(permissions.id, uniqueIds));
        return found.map((p) => p.code);
    }

    async create(data: CreateDepartmentDTO, db?: TransactionClient): Promise<DepartmentWithPermissions> {
        const execute = async (tx: TransactionClient): Promise<DepartmentWithPermissions> => {
            const { permissions: permissionIds, ...departmentData } = data;
            const [department] = await tx.insert(departments).values(departmentData).returning();
            const uniquePermissionIds = permissionIds ? [...new Set(permissionIds)] : [];
            let associatedPermissions: Permission[] = [];
            if (uniquePermissionIds.length > 0) {
                const relationsToInsert = uniquePermissionIds.map((permissionId) => ({
                    departmentId: department.id,
                    permissionId,
                }));
                await tx.insert(departmentPermissions).values(relationsToInsert);
                associatedPermissions = await tx.select().from(permissions).where(inArray(permissions.id, uniquePermissionIds));
            }
            return {
                ...department,
                permissions: associatedPermissions,
            };
        };
        if (db) {
            return execute(db);
        }
        return await this.db.transaction(async (tx) => execute(tx));
    }

    async update(id: string, data: UpdateDepartmentDTO, db?: TransactionClient): Promise<DepartmentWithPermissions | null> {
        const execute = async (tx: TransactionClient): Promise<DepartmentWithPermissions | null> => {
            const { permissions: permissionIds, ...departmentData } = data;
            let department: Department | undefined;
            if (Object.keys(departmentData).length > 0) {
                const [updated] = await tx
                    .update(departments)
                    .set({ ...departmentData, updatedAt: new Date() })
                    .where(eq(departments.id, id))
                    .returning();
                department = updated;
            } else {
                const [found] = await tx.select().from(departments).where(eq(departments.id, id)).for('update');
                department = found;
            }
            if (!department) {
                return null;
            }
            if (permissionIds !== undefined) {
                const uniquePermissionIds = [...new Set(permissionIds)];
                await tx.delete(departmentPermissions).where(eq(departmentPermissions.departmentId, id));
                if (uniquePermissionIds.length > 0) {
                    const relationsToInsert = uniquePermissionIds.map((permissionId) => ({
                        departmentId: id,
                        permissionId,
                    }));
                    await tx.insert(departmentPermissions).values(relationsToInsert);
                }
            }
            const departmentPerms = await tx
                .select({ permission: permissions })
                .from(departmentPermissions)
                .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
                .where(eq(departmentPermissions.departmentId, id));
            return {
                ...department,
                permissions: departmentPerms.map((p) => p.permission),
            };
        };
        if (db) {
            return execute(db);
        }
        return await this.db.transaction(async (tx) => execute(tx));
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(departments).where(eq(departments.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return await this.db.transaction(fn);
    }
}
