import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { departments, noticeDepartments, notices, noticeUsers, noticeViews, userDepartments, users } from '@/database/schema';
import { and, asc, count, desc, eq, exists, gt, ilike, inArray, isNull, notExists, or, sql } from 'drizzle-orm';
import type { AdminNotice, AudienceOptions, CreateNoticeDTO, Notice, NoticesListFilters, NoticesListResponse, UpdateNoticeDTO, UserNotice } from './types/notices.types';

type DbExecutor = DatabaseType | TransactionClient;

export interface INoticesRepository {
    findMany(page: number, limit: number, filters?: NoticesListFilters): Promise<NoticesListResponse>;
    findById(id: string): Promise<AdminNotice | null>;
    create(data: CreateNoticeDTO, db?: TransactionClient): Promise<AdminNotice>;
    update(id: string, data: UpdateNoticeDTO, options: { resetViews: boolean }, db?: TransactionClient): Promise<AdminNotice | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    findVisibleForUser(userId: string): Promise<UserNotice[]>;
    findVisibleByIdForUser(id: string, userId: string): Promise<UserNotice | null>;
    markViewed(id: string, userId: string): Promise<UserNotice | null>;
    hasPendingBlockingNotice(userId: string): Promise<boolean>;
    listAudienceOptions(): Promise<AudienceOptions>;
    findExistingDepartmentIds(ids: string[]): Promise<string[]>;
    findExistingUserIds(ids: string[]): Promise<string[]>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleNoticesRepository implements INoticesRepository {
    constructor(private readonly db: DatabaseType) {}

    private buildAudienceCondition(userId: string, now: Date) {
        const departmentAudience = and(
            eq(notices.audienceType, 'departments'),
            exists(
                this.db
                    .select({ one: sql`1` })
                    .from(noticeDepartments)
                    .innerJoin(userDepartments, eq(userDepartments.departmentId, noticeDepartments.departmentId))
                    .where(and(eq(noticeDepartments.noticeId, notices.id), eq(userDepartments.userId, userId))),
            ),
        );

        const userAudience = and(
            eq(notices.audienceType, 'users'),
            exists(
                this.db
                    .select({ one: sql`1` })
                    .from(noticeUsers)
                    .where(and(eq(noticeUsers.noticeId, notices.id), eq(noticeUsers.userId, userId))),
            ),
        );

        return and(eq(notices.isActive, true), or(isNull(notices.expiresAt), gt(notices.expiresAt, now)), or(eq(notices.audienceType, 'all'), departmentAudience, userAudience));
    }

    private async attachAudience(items: Notice[], executor: DbExecutor): Promise<AdminNotice[]> {
        if (items.length === 0) {
            return [];
        }

        const noticeIds = items.map((item) => item.id);

        // Executa em sequência: dentro de transações o Drizzle reutiliza o mesmo client do pg.
        const viewRows = await executor
            .select({ noticeId: noticeViews.noticeId, total: count() })
            .from(noticeViews)
            .where(inArray(noticeViews.noticeId, noticeIds))
            .groupBy(noticeViews.noticeId);
        const departmentRows = await executor
            .select({
                noticeId: noticeDepartments.noticeId,
                id: departments.id,
                name: departments.name,
            })
            .from(noticeDepartments)
            .innerJoin(departments, eq(noticeDepartments.departmentId, departments.id))
            .where(inArray(noticeDepartments.noticeId, noticeIds))
            .orderBy(asc(departments.name));
        const userRows = await executor
            .select({
                noticeId: noticeUsers.noticeId,
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
            })
            .from(noticeUsers)
            .innerJoin(users, eq(noticeUsers.userId, users.id))
            .where(inArray(noticeUsers.noticeId, noticeIds))
            .orderBy(asc(users.firstName), asc(users.lastName));

        const viewsByNotice = new Map<string, number>();
        for (const row of viewRows) {
            viewsByNotice.set(row.noticeId, Number(row.total ?? 0));
        }

        const departmentsByNotice = new Map<string, AdminNotice['audience']['departments']>();
        for (const row of departmentRows) {
            const list = departmentsByNotice.get(row.noticeId) ?? [];
            list.push({ id: row.id, name: row.name });
            departmentsByNotice.set(row.noticeId, list);
        }

        const usersByNotice = new Map<string, AdminNotice['audience']['users']>();
        for (const row of userRows) {
            const list = usersByNotice.get(row.noticeId) ?? [];
            list.push({
                id: row.id,
                name: `${row.firstName} ${row.lastName}`.trim(),
                email: row.email,
            });
            usersByNotice.set(row.noticeId, list);
        }

        return items.map((item) => ({
            ...item,
            audience: {
                departments: departmentsByNotice.get(item.id) ?? [],
                users: usersByNotice.get(item.id) ?? [],
            },
            viewsCount: viewsByNotice.get(item.id) ?? 0,
        }));
    }

    private async attachAudienceForId(id: string, executor: DbExecutor): Promise<AdminNotice | null> {
        const [notice] = await executor.select().from(notices).where(eq(notices.id, id));
        if (!notice) {
            return null;
        }
        const [withAudience] = await this.attachAudience([notice], executor);
        return withAudience ?? null;
    }

    async findMany(page: number, limit: number, filters?: NoticesListFilters): Promise<NoticesListResponse> {
        const offset = (page - 1) * limit;
        const conditions = [];

        if (filters?.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(notices.title, pattern), ilike(notices.message, pattern)));
        }
        if (filters?.isActive !== undefined) {
            conditions.push(eq(notices.isActive, filters.isActive));
        }
        if (filters?.isBlocking !== undefined) {
            conditions.push(eq(notices.isBlocking, filters.isBlocking));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ total: count() }).from(notices).where(whereClause);
        const total = Number(countResult?.total ?? 0);

        if (total === 0 || offset >= total) {
            return { notices: [], total };
        }

        const items = await this.db.select().from(notices).where(whereClause).orderBy(desc(notices.createdAt), desc(notices.id)).limit(limit).offset(offset);

        return {
            notices: await this.attachAudience(items, this.db),
            total,
        };
    }

    async findById(id: string): Promise<AdminNotice | null> {
        return this.attachAudienceForId(id, this.db);
    }

    async create(data: CreateNoticeDTO, db?: TransactionClient): Promise<AdminNotice> {
        const execute = async (tx: TransactionClient): Promise<AdminNotice> => {
            const [created] = await tx
                .insert(notices)
                .values({
                    title: data.title,
                    message: data.message,
                    audienceType: data.audienceType,
                    isBlocking: data.isBlocking,
                    isActive: data.isActive,
                    expiresAt: data.expiresAt ?? null,
                    createdById: data.createdById,
                })
                .returning();

            if (!created) {
                throw new Error('Falha ao criar aviso.');
            }

            await this.replaceAudience(tx, created.id, data.audienceType, data.departmentIds ?? [], data.userIds ?? []);

            const result = await this.attachAudienceForId(created.id, tx);
            if (!result) {
                throw new Error('Falha ao recarregar aviso criado.');
            }
            return result;
        };

        if (db) {
            return execute(db);
        }
        return this.db.transaction((tx) => execute(tx));
    }

    async update(id: string, data: UpdateNoticeDTO, options: { resetViews: boolean }, db?: TransactionClient): Promise<AdminNotice | null> {
        const execute = async (tx: TransactionClient): Promise<AdminNotice | null> => {
            const updateValues: Partial<typeof notices.$inferInsert> = {
                updatedById: data.updatedById,
                updatedAt: new Date(),
            };
            if (data.title !== undefined) updateValues.title = data.title;
            if (data.message !== undefined) updateValues.message = data.message;
            if (data.audienceType !== undefined) updateValues.audienceType = data.audienceType;
            if (data.isBlocking !== undefined) updateValues.isBlocking = data.isBlocking;
            if (data.isActive !== undefined) updateValues.isActive = data.isActive;
            if (data.expiresAt !== undefined) updateValues.expiresAt = data.expiresAt;

            const [updated] = await tx.update(notices).set(updateValues).where(eq(notices.id, id)).returning();
            if (!updated) {
                return null;
            }

            if (data.audienceType !== undefined) {
                await this.replaceAudience(tx, id, data.audienceType, data.departmentIds ?? [], data.userIds ?? []);
            }

            if (options.resetViews) {
                await tx.delete(noticeViews).where(eq(noticeViews.noticeId, id));
            }

            return this.attachAudienceForId(id, tx);
        };

        if (db) {
            return execute(db);
        }
        return this.db.transaction((tx) => execute(tx));
    }

    private async replaceAudience(tx: TransactionClient, noticeId: string, audienceType: Notice['audienceType'], departmentIds: string[], userIds: string[]): Promise<void> {
        await tx.delete(noticeDepartments).where(eq(noticeDepartments.noticeId, noticeId));
        await tx.delete(noticeUsers).where(eq(noticeUsers.noticeId, noticeId));

        if (audienceType === 'departments' && departmentIds.length > 0) {
            await tx.insert(noticeDepartments).values(departmentIds.map((departmentId) => ({ noticeId, departmentId })));
        }
        if (audienceType === 'users' && userIds.length > 0) {
            await tx.insert(noticeUsers).values(userIds.map((userId) => ({ noticeId, userId })));
        }
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(notices).where(eq(notices.id, id));
    }

    async findVisibleForUser(userId: string): Promise<UserNotice[]> {
        const now = new Date();
        const rows = await this.db
            .select({
                id: notices.id,
                title: notices.title,
                message: notices.message,
                isBlocking: notices.isBlocking,
                expiresAt: notices.expiresAt,
                createdAt: notices.createdAt,
                viewedAt: noticeViews.viewedAt,
            })
            .from(notices)
            .leftJoin(noticeViews, and(eq(noticeViews.noticeId, notices.id), eq(noticeViews.userId, userId)))
            .where(this.buildAudienceCondition(userId, now))
            .orderBy(desc(notices.createdAt), desc(notices.id));

        return rows;
    }

    async findVisibleByIdForUser(id: string, userId: string): Promise<UserNotice | null> {
        const now = new Date();
        const [row] = await this.db
            .select({
                id: notices.id,
                title: notices.title,
                message: notices.message,
                isBlocking: notices.isBlocking,
                expiresAt: notices.expiresAt,
                createdAt: notices.createdAt,
                viewedAt: noticeViews.viewedAt,
            })
            .from(notices)
            .leftJoin(noticeViews, and(eq(noticeViews.noticeId, notices.id), eq(noticeViews.userId, userId)))
            .where(and(eq(notices.id, id), this.buildAudienceCondition(userId, now)))
            .limit(1);

        return row ?? null;
    }

    async markViewed(id: string, userId: string): Promise<UserNotice | null> {
        await this.db.insert(noticeViews).values({ noticeId: id, userId }).onConflictDoNothing();
        return this.findVisibleByIdForUser(id, userId);
    }

    async hasPendingBlockingNotice(userId: string): Promise<boolean> {
        const now = new Date();
        const [row] = await this.db
            .select({ id: notices.id })
            .from(notices)
            .where(
                and(
                    this.buildAudienceCondition(userId, now),
                    eq(notices.isBlocking, true),
                    notExists(
                        this.db
                            .select({ one: sql`1` })
                            .from(noticeViews)
                            .where(and(eq(noticeViews.noticeId, notices.id), eq(noticeViews.userId, userId))),
                    ),
                ),
            )
            .limit(1);

        return Boolean(row);
    }

    async listAudienceOptions(): Promise<AudienceOptions> {
        const [departmentRows, userRows] = await Promise.all([
            this.db.select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)).limit(500),
            this.db
                .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email })
                .from(users)
                .where(eq(users.isActive, true))
                .orderBy(asc(users.firstName), asc(users.lastName))
                .limit(2000),
        ]);

        return {
            departments: departmentRows,
            users: userRows.map((row) => ({
                id: row.id,
                name: `${row.firstName} ${row.lastName}`.trim(),
                email: row.email,
            })),
        };
    }

    async findExistingDepartmentIds(ids: string[]): Promise<string[]> {
        if (ids.length === 0) return [];
        const rows = await this.db.select({ id: departments.id }).from(departments).where(inArray(departments.id, ids));
        return rows.map((row) => row.id);
    }

    async findExistingUserIds(ids: string[]): Promise<string[]> {
        if (ids.length === 0) return [];
        const rows = await this.db.select({ id: users.id }).from(users).where(inArray(users.id, ids));
        return rows.map((row) => row.id);
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
