import { TransactionClient } from '@/database';
import { IUserDepartmentsRepository } from '../../repositories/user-departments.repository';
import { Department } from '../../types/departments.types';

export class InMemoryUserDepartmentsRepository implements IUserDepartmentsRepository {
    public departments: Department[] = [];
    public userDepartmentsMap: Map<string, string[]> = new Map();

    async getDepartmentsByUserId(userId: string): Promise<Department[]> {
        const ids = this.userDepartmentsMap.get(userId) || [];
        return ids.map((id) => {
            const found = this.departments.find((d) => d.id === id);
            if (found) return found;
            return {
                id,
                name: id,
                description: null,
                hideInExternalMessages: false,
                createdById: null,
                updatedById: null,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
        });
    }

    async getDepartmentsIdsByUserId(userId: string): Promise<string[]> {
        return [...(this.userDepartmentsMap.get(userId) || [])];
    }

    async getDepartmentUsers(departmentId: string): Promise<string[]> {
        return [...this.userDepartmentsMap.entries()].filter(([, deptIds]) => deptIds.includes(departmentId)).map(([userId]) => userId);
    }

    async setDepartment(userId: string, departmentId: string, _grantedById?: string, _db?: TransactionClient): Promise<boolean> {
        const current = this.userDepartmentsMap.get(userId) || [];
        if (current.includes(departmentId)) {
            return false;
        }

        this.userDepartmentsMap.set(userId, [...current, departmentId]);
        return true;
    }

    async setDepartments(userId: string, departmentIds: string[], _grantedById?: string, _db?: TransactionClient): Promise<void> {
        this.userDepartmentsMap.set(userId, [...new Set(departmentIds)]);
    }

    async removeDepartment(userId: string, departmentId: string, _db?: TransactionClient): Promise<boolean> {
        const current = this.userDepartmentsMap.get(userId) || [];
        if (!current.includes(departmentId)) {
            return false;
        }

        this.userDepartmentsMap.set(
            userId,
            current.filter((id) => id !== departmentId),
        );
        return true;
    }

    async removeAllDepartments(userId: string, _db?: TransactionClient): Promise<void> {
        this.userDepartmentsMap.delete(userId);
    }
}
