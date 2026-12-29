import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { departmentPermissions, departments, permissions, userDepartments, users } from '@/database/schema';
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { CreateUserDTO, UpdateUserDTO, User, UserDepartmentSummary, UsersFilters, UsersFindManyResponse } from '../types/users.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAFE_USER_COLUMNS = {
    id: users.id,
    firstName: users.firstName,
    lastName: users.lastName,
    phone: users.phone,
    birthDate: users.birthDate,
    professionalCouncilType: users.professionalCouncilType,
    professionalCouncilState: users.professionalCouncilState,
    professionalCouncilNumber: users.professionalCouncilNumber,
    professionalRqe: users.professionalRqe,
    professionalCouncilDocumentUploadId: users.professionalCouncilDocumentUploadId,
    avatarUploadId: users.avatarUploadId,
    email: users.email,
    isEmailConfirmed: users.isEmailConfirmed,
    isSuperUser: users.isSuperUser,
    isActive: users.isActive,
    defaultDashboard: users.defaultDashboard,
    isTwoFactorEnabled: users.isTwoFactorEnabled,
    tokensRevokedAt: users.tokensRevokedAt,
    createdAt: users.createdAt,
    updatedAt: users.updatedAt,
    lastLoginAt: users.lastLoginAt,
};

export interface UserAuthSecurityState {
    isActive: boolean;
    tokensRevokedAt: Date | null;
    isEmailConfirmed: boolean;
}

export interface IUsersRepository {
    checkDepartmentsExist(ids: string[]): Promise<boolean>;
    getDepartmentsPermissionCodes(departmentIds: string[]): Promise<string[]>;
    findMany(page: number, limit: number, filters?: UsersFilters): Promise<UsersFindManyResponse>;
    findByEmail(email: string): Promise<User | null>;
    findById(id: string, db?: TransactionClient): Promise<User | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<User | null>;
    create(data: CreateUserDTO, grantedById?: string, db?: TransactionClient): Promise<User>;
    update(userId: string, data: UpdateUserDTO, db?: TransactionClient): Promise<User | null>;
    updateAvatar(userId: string, avatarUploadId: string | null, db?: TransactionClient): Promise<User | null>;
    updateProfessionalCouncilDocument(userId: string, uploadId: string | null, db?: TransactionClient): Promise<User | null>;
    delete(userId: string, db?: TransactionClient): Promise<void>;
    isUserSuperAdmin(userId: string): Promise<boolean>;
    isUserActive(userId: string, db?: TransactionClient): Promise<boolean>;
    getAuthSecurityState(userId: string): Promise<UserAuthSecurityState | null>;
    updateStatus(userId: string, isActive: boolean, db?: TransactionClient): Promise<User | null>;
    getTokensRevokedAt(userId: string): Promise<Date | null>;
    setTokensRevokedAt(userId: string, now: Date, db?: TransactionClient): Promise<void>;
    updatePassword(userId: string, newPassword: string, options?: { confirmEmail?: boolean }, db?: TransactionClient): Promise<User>;
    updateLastLogin(userId: string, date: Date): Promise<void>;
    confirmEmail(userId: string, expectedEmail?: string): Promise<boolean>;
    updateTwoFactor(userId: string, totpSecret: string | null, isTwoFactorEnabled: boolean, db?: TransactionClient): Promise<User>;
    enableTwoFactorIfDisabled(userId: string, totpSecret: string, db?: TransactionClient): Promise<User | null>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleUsersRepository implements IUsersRepository {
    constructor(private readonly db: DatabaseType) {}

    async checkDepartmentsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }
        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ id: departments.id }).from(departments).where(inArray(departments.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async getDepartmentsPermissionCodes(departmentIds: string[]): Promise<string[]> {
        if (!departmentIds || departmentIds.length === 0) {
            return [];
        }
        const results = await this.db
            .selectDistinct({ code: permissions.code })
            .from(departmentPermissions)
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(inArray(departmentPermissions.departmentId, departmentIds));
        return results.map((row) => row.code);
    }

    async findMany(page: number, limit: number, filters?: UsersFilters): Promise<UsersFindManyResponse> {
        const offset = (page - 1) * limit;
        const conditions = [];
        if (filters?.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(users.firstName, pattern), ilike(users.lastName, pattern), ilike(users.email, pattern)));
        }
        if (typeof filters?.isEmailConfirmed === 'boolean') {
            conditions.push(eq(users.isEmailConfirmed, filters.isEmailConfirmed));
        }
        if (typeof filters?.isActive === 'boolean') {
            conditions.push(eq(users.isActive, filters.isActive));
        }
        if (filters?.startDate) {
            conditions.push(gte(users.createdAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(users.createdAt, filters.endDate));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ count: count() }).from(users).where(whereClause);
        const total = Number(countResult?.count ?? 0);
        if (total === 0 || offset >= total) {
            return { users: [], total };
        }
        const items = await this.db.select(SAFE_USER_COLUMNS).from(users).where(whereClause).orderBy(desc(users.createdAt)).limit(limit).offset(offset);
        const userIds = items.map((item) => item.id);
        const departmentsByUserId = new Map<string, UserDepartmentSummary[]>();
        if (userIds.length > 0) {
            const userDepartmentRows = await this.db
                .select({
                    userId: userDepartments.userId,
                    id: departments.id,
                    name: departments.name,
                })
                .from(userDepartments)
                .innerJoin(departments, eq(userDepartments.departmentId, departments.id))
                .where(inArray(userDepartments.userId, userIds))
                .orderBy(asc(departments.name));
            for (const row of userDepartmentRows) {
                const list = departmentsByUserId.get(row.userId);
                if (list) {
                    list.push({ id: row.id, name: row.name });
                } else {
                    departmentsByUserId.set(row.userId, [{ id: row.id, name: row.name }]);
                }
            }
        }
        return {
            users: items.map((item) => ({
                ...item,
                departments: departmentsByUserId.get(item.id) ?? [],
            })),
            total,
        };
    }

    async findByEmail(email: string): Promise<User | null> {
        const [result] = await this.db.select().from(users).where(eq(users.email, email));
        return result || null;
    }

    async findById(id: string, db?: TransactionClient): Promise<User | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [result] = await executor.select().from(users).where(eq(users.id, id));
        return result || null;
    }

    async findByIdForUpdate(id: string, db: TransactionClient): Promise<User | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [result] = await db.select().from(users).where(eq(users.id, id)).for('update');
        return result || null;
    }

    async create(data: CreateUserDTO, grantedById?: string, db?: TransactionClient): Promise<User> {
        const execute = async (executor: DatabaseType | TransactionClient): Promise<User> => {
            const { departments: departmentsList, ...userData } = data;
            const [user] = await executor.insert(users).values(userData).returning();
            if (departmentsList && departmentsList.length > 0) {
                const uniqueDepartments = [...new Set(departmentsList)];
                const departmentsToInsert = uniqueDepartments.map((depId) => ({
                    departmentId: depId,
                    userId: user.id,
                    grantedById: grantedById ?? null,
                }));
                await executor.insert(userDepartments).values(departmentsToInsert);
            }
            return { ...user };
        };
        if (db) {
            return execute(db);
        }
        return await this.db.transaction(async (tx) => execute(tx));
    }

    async update(userId: string, data: UpdateUserDTO, db?: TransactionClient): Promise<User | null> {
        const executor = db || this.db;
        const [result] = await executor
            .update(users)
            .set({ ...data, updatedAt: new Date() })
            .where(eq(users.id, userId))
            .returning();
        return result || null;
    }

    async updateAvatar(userId: string, avatarUploadId: string | null, db?: TransactionClient): Promise<User | null> {
        if (!UUID_REGEX.test(userId)) {
            return null;
        }
        if (avatarUploadId !== null && !UUID_REGEX.test(avatarUploadId)) {
            return null;
        }
        const executor = db || this.db;
        const [result] = await executor.update(users).set({ avatarUploadId, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
        return result || null;
    }

    async updateProfessionalCouncilDocument(userId: string, uploadId: string | null, db?: TransactionClient): Promise<User | null> {
        if (!UUID_REGEX.test(userId)) {
            return null;
        }
        if (uploadId !== null && !UUID_REGEX.test(uploadId)) {
            return null;
        }
        const executor = db || this.db;
        const [result] = await executor
            .update(users)
            .set({ professionalCouncilDocumentUploadId: uploadId, updatedAt: new Date() })
            .where(eq(users.id, userId))
            .returning();
        return result || null;
    }

    async delete(userId: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(users).where(eq(users.id, userId));
    }

    async isUserSuperAdmin(userId: string): Promise<boolean> {
        const [result] = await this.db.select({ isSuperUser: users.isSuperUser }).from(users).where(eq(users.id, userId));
        return result?.isSuperUser || false;
    }

    async isUserActive(userId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(userId)) return false;
        const executor = db || this.db;
        const [result] = await executor.select({ isActive: users.isActive }).from(users).where(eq(users.id, userId));
        return result?.isActive ?? false;
    }

    async getAuthSecurityState(userId: string): Promise<UserAuthSecurityState | null> {
        if (!UUID_REGEX.test(userId)) {
            return null;
        }
        const [result] = await this.db
            .select({
                isActive: users.isActive,
                tokensRevokedAt: users.tokensRevokedAt,
                isEmailConfirmed: users.isEmailConfirmed,
            })
            .from(users)
            .where(eq(users.id, userId));
        return result ?? null;
    }

    async updateStatus(userId: string, isActive: boolean, db?: TransactionClient): Promise<User | null> {
        const executor = db || this.db;
        const [result] = await executor.update(users).set({ isActive, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
        return result || null;
    }

    async getTokensRevokedAt(userId: string): Promise<Date | null> {
        const [user] = await this.db.select({ tokensRevokedAt: users.tokensRevokedAt }).from(users).where(eq(users.id, userId));
        return user?.tokensRevokedAt || null;
    }

    async setTokensRevokedAt(userId: string, date: Date, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        const isoDate = date.toISOString();
        await executor
            .update(users)
            .set({
                tokensRevokedAt: sql`GREATEST(COALESCE(${users.tokensRevokedAt}, ${isoDate}::timestamptz), ${isoDate}::timestamptz)`,
            })
            .where(eq(users.id, userId));
    }

    async updatePassword(userId: string, newPassword: string, options?: { confirmEmail?: boolean }, db?: TransactionClient): Promise<User> {
        const executor = db || this.db;
        const updateData: { passwordHash: string; updatedAt: Date; isEmailConfirmed?: boolean } = {
            passwordHash: newPassword,
            updatedAt: new Date(),
        };
        if (options?.confirmEmail) {
            updateData.isEmailConfirmed = true;
        }
        const [result] = await executor.update(users).set(updateData).where(eq(users.id, userId)).returning();
        return result;
    }

    async updateLastLogin(userId: string, date: Date): Promise<void> {
        await this.db.update(users).set({ lastLoginAt: date }).where(eq(users.id, userId));
    }

    async confirmEmail(userId: string, expectedEmail?: string): Promise<boolean> {
        const conditions = [eq(users.id, userId), eq(users.isActive, true), eq(users.isEmailConfirmed, false)];
        if (expectedEmail) {
            conditions.push(eq(users.email, expectedEmail));
        }
        const updated = await this.db
            .update(users)
            .set({ isEmailConfirmed: true, updatedAt: new Date() })
            .where(and(...conditions))
            .returning({ id: users.id });
        return updated.length > 0;
    }

    async updateTwoFactor(userId: string, totpSecret: string | null, isTwoFactorEnabled: boolean, db?: TransactionClient): Promise<User> {
        const executor = db || this.db;
        const [updated] = await executor.update(users).set({ totpSecret, isTwoFactorEnabled, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
        return updated;
    }

    async enableTwoFactorIfDisabled(userId: string, totpSecret: string, db?: TransactionClient): Promise<User | null> {
        const executor = db || this.db;
        const [updated] = await executor
            .update(users)
            .set({ totpSecret, isTwoFactorEnabled: true, updatedAt: new Date() })
            .where(and(eq(users.id, userId), eq(users.isTwoFactorEnabled, false)))
            .returning();
        return updated || null;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return await this.db.transaction(fn);
    }
}
