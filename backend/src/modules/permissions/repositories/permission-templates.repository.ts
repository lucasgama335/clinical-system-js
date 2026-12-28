import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { permissionTemplatePermissions, permissionTemplates, permissions } from '@/database/schema';
import { asc, count, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { Permission } from '../types/permissions.types';
import type {
    PermissionTemplate,
    PermissionTemplateFilters,
    PermissionTemplatesFindMany,
    PermissionTemplateSummary,
    PermissionTemplateWithPermissions,
} from '../types/permission-templates.types';

export interface CreatePermissionTemplateInput {
    name: string;
    description: string | null;
    createdById: string;
    permissionIds: string[];
}

export interface UpdatePermissionTemplateInput {
    name?: string;
    description?: string | null;
    updatedById: string;
    permissionIds?: string[];
}

export interface IPermissionTemplatesRepository {
    findMany(page: number, limit: number, filters?: PermissionTemplateFilters): Promise<PermissionTemplatesFindMany>;
    findById(id: string): Promise<PermissionTemplate | null>;
    findByIdWithPermissions(id: string): Promise<PermissionTemplateWithPermissions | null>;
    findByName(name: string): Promise<PermissionTemplate | null>;
    checkPermissionsExist(ids: string[]): Promise<boolean>;
    getPermissionCodesByIds(ids: string[]): Promise<string[]>;
    create(data: CreatePermissionTemplateInput, db?: TransactionClient): Promise<PermissionTemplateWithPermissions>;
    update(id: string, data: UpdatePermissionTemplateInput, db?: TransactionClient): Promise<PermissionTemplateWithPermissions | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePermissionTemplatesRepository implements IPermissionTemplatesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: PermissionTemplateFilters): Promise<PermissionTemplatesFindMany> {
        const offset = (page - 1) * limit;
        const search = filters?.search?.trim();
        const whereClause = search
            ? or(
                  ilike(permissionTemplates.name, `%${escapeLikePattern(search)}%`),
                  ilike(permissionTemplates.description, `%${escapeLikePattern(search)}%`),
              )
            : undefined;

        const [countResult] = await this.db.select({ count: count() }).from(permissionTemplates).where(whereClause);
        const total = Number(countResult?.count ?? 0);

        if (total === 0 || offset >= total) {
            return { templates: [], total };
        }

        const rows = await this.db
            .select({
                id: permissionTemplates.id,
                name: permissionTemplates.name,
                description: permissionTemplates.description,
                createdAt: permissionTemplates.createdAt,
                updatedAt: permissionTemplates.updatedAt,
                permissionCount: count(permissionTemplatePermissions.id),
            })
            .from(permissionTemplates)
            .leftJoin(
                permissionTemplatePermissions,
                eq(permissionTemplatePermissions.templateId, permissionTemplates.id),
            )
            .where(whereClause)
            .groupBy(permissionTemplates.id)
            .orderBy(asc(permissionTemplates.name))
            .limit(limit)
            .offset(offset);

        const templates: PermissionTemplateSummary[] = rows.map((row) => ({
            ...row,
            permissionCount: Number(row.permissionCount),
        }));

        return { templates, total };
    }

    async findById(id: string): Promise<PermissionTemplate | null> {
        const [row] = await this.db.select().from(permissionTemplates).where(eq(permissionTemplates.id, id)).limit(1);
        return row ?? null;
    }

    async findByIdWithPermissions(id: string): Promise<PermissionTemplateWithPermissions | null> {
        const [template] = await this.db.select().from(permissionTemplates).where(eq(permissionTemplates.id, id)).limit(1);
        if (!template) {
            return null;
        }
        const permissionRows = await this.db
            .select({ permission: permissions })
            .from(permissionTemplatePermissions)
            .innerJoin(permissions, eq(permissionTemplatePermissions.permissionId, permissions.id))
            .where(eq(permissionTemplatePermissions.templateId, id))
            .orderBy(asc(permissions.code));

        return {
            ...template,
            permissions: permissionRows.map((row) => row.permission),
        };
    }

    async findByName(name: string): Promise<PermissionTemplate | null> {
        const [row] = await this.db
            .select()
            .from(permissionTemplates)
            .where(sql`lower(${permissionTemplates.name}) = lower(${name})`)
            .limit(1);
        return row ?? null;
    }

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (ids.length === 0) {
            return true;
        }
        const uniqueIds = [...new Set(ids)];
        const found = await this.db
            .select({ id: permissions.id })
            .from(permissions)
            .where(inArray(permissions.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async getPermissionCodesByIds(ids: string[]): Promise<string[]> {
        if (ids.length === 0) {
            return [];
        }
        const uniqueIds = [...new Set(ids)];
        const found = await this.db
            .select({ code: permissions.code })
            .from(permissions)
            .where(inArray(permissions.id, uniqueIds));
        return found.map((row) => row.code);
    }

    private async loadPermissionsByIds(ids: string[], tx: TransactionClient): Promise<Permission[]> {
        if (ids.length === 0) {
            return [];
        }
        return tx.select().from(permissions).where(inArray(permissions.id, ids)).orderBy(asc(permissions.code));
    }

    async create(data: CreatePermissionTemplateInput, db?: TransactionClient): Promise<PermissionTemplateWithPermissions> {
        const execute = async (tx: TransactionClient): Promise<PermissionTemplateWithPermissions> => {
            const uniquePermissionIds = [...new Set(data.permissionIds)];
            const [created] = await tx
                .insert(permissionTemplates)
                .values({
                    name: data.name,
                    description: data.description,
                    createdById: data.createdById,
                })
                .returning();

            if (uniquePermissionIds.length > 0) {
                await tx.insert(permissionTemplatePermissions).values(
                    uniquePermissionIds.map((permissionId) => ({
                        templateId: created.id,
                        permissionId,
                    })),
                );
            }

            const associatedPermissions = await this.loadPermissionsByIds(uniquePermissionIds, tx);
            return { ...created, permissions: associatedPermissions };
        };

        if (db) {
            return execute(db);
        }
        return this.db.transaction((tx) => execute(tx));
    }

    async update(id: string, data: UpdatePermissionTemplateInput, db?: TransactionClient): Promise<PermissionTemplateWithPermissions | null> {
        const execute = async (tx: TransactionClient): Promise<PermissionTemplateWithPermissions | null> => {
            const { permissionIds, ...templateData } = data;
            let template: PermissionTemplate | undefined;

            if (Object.keys(templateData).length > 0) {
                const [updated] = await tx
                    .update(permissionTemplates)
                    .set({ ...templateData, updatedAt: new Date() })
                    .where(eq(permissionTemplates.id, id))
                    .returning();
                template = updated;
            } else {
                const [found] = await tx.select().from(permissionTemplates).where(eq(permissionTemplates.id, id)).for('update');
                template = found;
            }

            if (!template) {
                return null;
            }

            if (permissionIds !== undefined) {
                const uniquePermissionIds = [...new Set(permissionIds)];
                await tx
                    .delete(permissionTemplatePermissions)
                    .where(eq(permissionTemplatePermissions.templateId, id));
                if (uniquePermissionIds.length > 0) {
                    await tx.insert(permissionTemplatePermissions).values(
                        uniquePermissionIds.map((permissionId) => ({
                            templateId: id,
                            permissionId,
                        })),
                    );
                }
                const associatedPermissions = await this.loadPermissionsByIds(uniquePermissionIds, tx);
                return { ...template, permissions: associatedPermissions };
            }

            const permissionRows = await tx
                .select({ permission: permissions })
                .from(permissionTemplatePermissions)
                .innerJoin(permissions, eq(permissionTemplatePermissions.permissionId, permissions.id))
                .where(eq(permissionTemplatePermissions.templateId, id))
                .orderBy(asc(permissions.code));

            return { ...template, permissions: permissionRows.map((row) => row.permission) };
        };

        if (db) {
            return execute(db);
        }
        return this.db.transaction((tx) => execute(tx));
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(permissionTemplates).where(eq(permissionTemplates.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
