import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { permissions } from '@/database/schema';
import { and, asc, count, desc, eq, gte, ilike, like, lte, or, sql, type SQL } from 'drizzle-orm';
import {
    CreatePermissionDTO,
    Permission,
    PermissionsCatalogFilters,
    PermissionsCatalogFindMany,
    PermissionsFilters,
    PermissionsFindMany,
    UpdatePermissionDTO,
} from '../types/permissions.types';

export interface IPermissionsRepository {
    findMany(page: number, limit: number, filters?: PermissionsFilters): Promise<PermissionsFindMany>;
    findCatalog(page: number, limit: number, filters?: PermissionsCatalogFilters): Promise<PermissionsCatalogFindMany>;
    findById(id: string): Promise<Permission | null>;
    findByCode(code: string): Promise<Permission | null>;
    create(data: CreatePermissionDTO, db?: TransactionClient): Promise<Permission>;
    update(id: string, data: UpdatePermissionDTO, db?: TransactionClient): Promise<Permission | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePermissionsRepository implements IPermissionsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: PermissionsFilters): Promise<PermissionsFindMany> {
        const offset = (page - 1) * limit;

        const conditions = [];

        if (filters?.code) {
            conditions.push(ilike(permissions.code, `%${escapeLikePattern(filters.code)}%`));
        }
        if (filters?.startDate) {
            conditions.push(gte(permissions.createdAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(permissions.createdAt, filters.endDate));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const [countResult] = await this.db.select({ count: count() }).from(permissions).where(whereClause);
        const total = Number(countResult?.count ?? 0);

        if (total === 0 || offset >= total) {
            return { permissions: [], total };
        }

        const items = await this.db.select().from(permissions).where(whereClause).orderBy(desc(permissions.createdAt)).limit(limit).offset(offset);

        return {
            permissions: items,
            total,
        };
    }

    async findCatalog(page: number, limit: number, filters?: PermissionsCatalogFilters): Promise<PermissionsCatalogFindMany> {
        const offset = (page - 1) * limit;
        const search = filters?.search?.trim();
        const searchCondition: SQL | undefined = search
            ? or(
                  ilike(permissions.code, `%${escapeLikePattern(search)}%`),
                  ilike(permissions.description, `%${escapeLikePattern(search)}%`),
              )
            : undefined;

        const conditions: SQL[] = [];
        if (searchCondition) {
            conditions.push(searchCondition);
        }
        if (filters?.resource) {
            conditions.push(like(permissions.code, `${filters.resource}:%`));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const [countResult] = await this.db.select({ count: count() }).from(permissions).where(whereClause);
        const total = Number(countResult?.count ?? 0);

        const resourceExpression = sql<string>`split_part(${permissions.code}, ':', 1)`;
        const resourceRows = await this.db
            .select({
                resource: resourceExpression,
                total: count(),
            })
            .from(permissions)
            .where(searchCondition)
            .groupBy(resourceExpression);
        const resources = resourceRows
            .map((row) => ({ resource: row.resource, total: Number(row.total) }))
            .sort((a, b) => a.resource.localeCompare(b.resource));

        if (total === 0 || offset >= total) {
            return { permissions: [], total, resources };
        }

        const items = await this.db
            .select()
            .from(permissions)
            .where(whereClause)
            .orderBy(asc(permissions.code))
            .limit(limit)
            .offset(offset);

        return {
            permissions: items,
            total,
            resources,
        };
    }

    async findById(id: string): Promise<Permission | null> {
        const [result] = await this.db.select().from(permissions).where(eq(permissions.id, id));
        return result || null;
    }

    async findByCode(code: string): Promise<Permission | null> {
        const [result] = await this.db.select().from(permissions).where(eq(permissions.code, code));
        return result || null;
    }

    async create(data: CreatePermissionDTO, db?: TransactionClient): Promise<Permission> {
        const executor = db || this.db;
        const [result] = await executor.insert(permissions).values(data).returning();
        return result;
    }

    async update(id: string, data: UpdatePermissionDTO, db?: TransactionClient): Promise<Permission | null> {
        const executor = db || this.db;
        const [result] = await executor
            .update(permissions)
            .set({ ...data, updatedAt: new Date() })
            .where(eq(permissions.id, id))
            .returning();
        return result || null;
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(permissions).where(eq(permissions.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return await this.db.transaction(fn);
    }
}
