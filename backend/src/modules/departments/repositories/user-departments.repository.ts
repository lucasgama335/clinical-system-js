import { DatabaseType, TransactionClient } from '@/database';
import { departments, userDepartments, users } from '@/database/schema';
import { and, eq, getTableColumns } from 'drizzle-orm';
import { Department } from '../types/departments.types';

export interface IUserDepartmentsRepository {
    getDepartmentsByUserId(userId: string): Promise<Department[]>;
    getDepartmentsIdsByUserId(userId: string): Promise<string[]>;
    getDepartmentUsers(departmentId: string): Promise<string[]>;
    setDepartment(userId: string, departmentId: string, grantedById?: string, db?: TransactionClient): Promise<boolean>;
    setDepartments(userId: string, departmentIds: string[], grantedById?: string, db?: TransactionClient): Promise<void>;
    removeDepartment(userId: string, departmentId: string, db?: TransactionClient): Promise<boolean>;
    removeAllDepartments(userId: string, db?: TransactionClient): Promise<void>;
}

export class DrizzleUserDepartmentsRepository implements IUserDepartmentsRepository {
    constructor(private readonly db: DatabaseType) {}

    async getDepartmentsByUserId(userId: string): Promise<Department[]> {
        const departmentsColumns = getTableColumns(departments);
        const results = await this.db
            .select(departmentsColumns)
            .from(userDepartments)
            .innerJoin(departments, eq(userDepartments.departmentId, departments.id))
            .where(eq(userDepartments.userId, userId));

        return results;
    }

    async getDepartmentsIdsByUserId(userId: string): Promise<string[]> {
        const results = await this.db.select({ departmentId: userDepartments.departmentId }).from(userDepartments).where(eq(userDepartments.userId, userId));

        return results.map((bond) => bond.departmentId);
    }

    async getDepartmentUsers(departmentId: string): Promise<string[]> {
        const results = await this.db
            .select({ id: users.id })
            .from(userDepartments)
            .innerJoin(users, eq(userDepartments.userId, users.id))
            .where(eq(userDepartments.departmentId, departmentId));

        return results.map((result) => result.id);
    }

    async setDepartment(userId: string, departmentId: string, grantedById?: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const inserted = await executor
            .insert(userDepartments)
            .values({ userId, departmentId, grantedById: grantedById ?? null })
            .onConflictDoNothing()
            .returning({ id: userDepartments.id });

        return inserted.length > 0;
    }

    async setDepartments(userId: string, departmentIds: string[], grantedById?: string, db?: TransactionClient): Promise<void> {
        const execute = async (tx: TransactionClient): Promise<void> => {
            await tx.delete(userDepartments).where(eq(userDepartments.userId, userId));

            const uniqueIds = [...new Set(departmentIds)];
            if (uniqueIds.length > 0) {
                const relationsToInsert = uniqueIds.map((departmentId) => ({
                    userId,
                    departmentId,
                    grantedById: grantedById ?? null,
                }));

                await tx.insert(userDepartments).values(relationsToInsert);
            }
        };

        if (db) {
            await execute(db);
            return;
        }

        await this.db.transaction(async (tx) => execute(tx));
    }

    async removeDepartment(userId: string, departmentId: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const conditions = [eq(userDepartments.userId, userId), eq(userDepartments.departmentId, departmentId)];
        const deleted = await executor
            .delete(userDepartments)
            .where(and(...conditions))
            .returning({ id: userDepartments.id });

        return deleted.length > 0;
    }

    async removeAllDepartments(userId: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(userDepartments).where(eq(userDepartments.userId, userId));
    }
}
