import { TransactionClient } from '@/database';
import { IUsersRepository, UserAuthSecurityState } from '../../repositories/users.repository';
import { CreateUserDTO, toSafeUser, UpdateUserDTO, User, UsersFilters, UsersFindManyResponse } from '../../types/users.types';

export class InMemoryUsersRepository implements IUsersRepository {
    public items: User[] = [];
    public validDepartmentIds: Set<string> = new Set();

    public userDepartmentsMap: Map<string, string[]> = new Map();
    public departmentPermissionCodesMap: Map<string, string[]> = new Map();

    async checkDepartmentsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) return true;
        return ids.every((id) => this.validDepartmentIds.has(id));
    }

    async getDepartmentsPermissionCodes(departmentIds: string[]): Promise<string[]> {
        const codes = departmentIds.flatMap((id) => this.departmentPermissionCodesMap.get(id) ?? []);
        return [...new Set(codes)];
    }

    async findMany(page: number, limit: number, filters?: UsersFilters): Promise<UsersFindManyResponse> {
        let filtered = [...this.items];

        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((u) => u.firstName.toLowerCase().includes(term) || u.lastName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term));
        }
        if (typeof filters?.isEmailConfirmed === 'boolean') {
            filtered = filtered.filter((u) => u.isEmailConfirmed === filters.isEmailConfirmed);
        }
        if (typeof filters?.isActive === 'boolean') {
            filtered = filtered.filter((u) => u.isActive === filters.isActive);
        }
        if (filters?.startDate) {
            filtered = filtered.filter((u) => u.createdAt >= filters.startDate!);
        }
        if (filters?.endDate) {
            filtered = filtered.filter((u) => u.createdAt <= filters.endDate!);
        }

        filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        const offset = (page - 1) * limit;
        return {
            users: filtered.slice(offset, offset + limit).map((u) => ({
                ...toSafeUser(u),
                departments: (u.departments ?? []).map((d) => ({ id: d.id, name: d.name })),
            })),
            total: filtered.length,
        };
    }

    async findByEmail(email: string): Promise<User | null> {
        return this.items.find((u) => u.email === email) || null;
    }

    async findById(id: string, _db?: TransactionClient): Promise<User | null> {
        return this.items.find((u) => u.id === id) || null;
    }

    async findByIdForUpdate(id: string, _db: TransactionClient): Promise<User | null> {
        return this.findById(id);
    }

    async create(data: CreateUserDTO, _grantedById?: string, _db?: TransactionClient): Promise<User> {
        const { departments: departmentsList, ...userData } = data;

        const newUser: User = {
            id: `user-${Math.random().toString(36).substring(2, 9)}`,
            isSuperUser: false,
            isEmailConfirmed: false,
            tokensRevokedAt: null,
            lastLoginAt: null,
            isActive: data.isActive ?? true,
            defaultDashboard: data.defaultDashboard ?? 'professional',
            createdAt: new Date(),
            updatedAt: new Date(),
            ...userData,
            phone: userData.phone ?? null,
            birthDate: userData.birthDate ?? null,
            professionalCouncilType: userData.professionalCouncilType ?? null,
            professionalCouncilState: userData.professionalCouncilState ?? null,
            professionalCouncilNumber: userData.professionalCouncilNumber ?? null,
            professionalRqe: userData.professionalRqe ?? null,
            professionalCouncilDocumentUploadId: userData.professionalCouncilDocumentUploadId ?? null,
            avatarUploadId: userData.avatarUploadId ?? null,
            totpSecret: userData.totpSecret ?? null,
            isTwoFactorEnabled: userData.isTwoFactorEnabled ?? false,
        };

        this.items.push(newUser);

        if (departmentsList && departmentsList.length > 0) {
            this.userDepartmentsMap.set(newUser.id, [...new Set(departmentsList)]);
        }

        return newUser;
    }

    async update(userId: string, data: UpdateUserDTO, _db?: TransactionClient): Promise<User | null> {
        const index = this.items.findIndex((u) => u.id === userId);
        if (index === -1) return null;

        this.items[index] = {
            ...this.items[index],
            ...data,
            updatedAt: new Date(),
        };
        return this.items[index];
    }

    async updateAvatar(userId: string, avatarUploadId: string | null, _db?: TransactionClient): Promise<User | null> {
        const index = this.items.findIndex((u) => u.id === userId);
        if (index === -1) return null;

        this.items[index] = {
            ...this.items[index],
            avatarUploadId,
            updatedAt: new Date(),
        };
        return this.items[index];
    }

    async updateProfessionalCouncilDocument(userId: string, uploadId: string | null, _db?: TransactionClient): Promise<User | null> {
        const index = this.items.findIndex((u) => u.id === userId);
        if (index === -1) return null;
        this.items[index] = {
            ...this.items[index],
            professionalCouncilDocumentUploadId: uploadId,
            updatedAt: new Date(),
        };
        return this.items[index];
    }

    async delete(userId: string, _db?: TransactionClient): Promise<void> {
        this.items = this.items.filter((u) => u.id !== userId);
        this.userDepartmentsMap.delete(userId);
    }

    async isUserSuperAdmin(userId: string): Promise<boolean> {
        return this.items.find((u) => u.id === userId)?.isSuperUser || false;
    }

    async isUserActive(userId: string): Promise<boolean> {
        const user = this.items.find((u) => u.id === userId);
        return user?.isActive ?? false;
    }

    async getAuthSecurityState(userId: string): Promise<UserAuthSecurityState | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;

        return {
            isActive: user.isActive,
            tokensRevokedAt: user.tokensRevokedAt,
            isEmailConfirmed: user.isEmailConfirmed,
        };
    }

    async updateStatus(userId: string, isActive: boolean, _db?: TransactionClient): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        user.isActive = isActive;
        user.updatedAt = new Date();
        return { ...user };
    }

    async getTokensRevokedAt(userId: string): Promise<Date | null> {
        return this.items.find((u) => u.id === userId)?.tokensRevokedAt || null;
    }

    async setTokensRevokedAt(userId: string, date: Date, _db?: TransactionClient): Promise<void> {
        const user = this.items.find((u) => u.id === userId);
        if (user) user.tokensRevokedAt = date;
    }

    async updatePassword(userId: string, newPassword: string, options?: { confirmEmail?: boolean }, _db?: TransactionClient): Promise<User> {
        const userIndex = this.items.findIndex((u) => u.id === userId);
        if (userIndex !== -1) {
            this.items[userIndex].passwordHash = newPassword;
            this.items[userIndex].updatedAt = new Date();
            if (options?.confirmEmail) {
                this.items[userIndex].isEmailConfirmed = true;
            }
        }
        return this.items[userIndex];
    }

    async updateLastLogin(userId: string, date: Date): Promise<void> {
        const user = this.items.find((u) => u.id === userId);
        if (user) user.lastLoginAt = date;
    }

    async confirmEmail(userId: string, expectedEmail?: string): Promise<boolean> {
        const user = this.items.find((u) => u.id === userId);
        if (!user || !user.isActive || user.isEmailConfirmed) {
            return false;
        }
        if (expectedEmail && user.email !== expectedEmail) {
            return false;
        }
        user.isEmailConfirmed = true;
        user.updatedAt = new Date();
        return true;
    }

    async updateTwoFactor(userId: string, totpSecret: string | null, isTwoFactorEnabled: boolean, _db?: TransactionClient): Promise<User> {
        const index = this.items.findIndex((u) => u.id === userId);
        const updated: User = {
            ...this.items[index],
            totpSecret,
            isTwoFactorEnabled,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return updated;
    }

    async enableTwoFactorIfDisabled(userId: string, totpSecret: string, _db?: TransactionClient): Promise<User | null> {
        const index = this.items.findIndex((u) => u.id === userId && !u.isTwoFactorEnabled);
        if (index === -1) return null;

        const updated: User = {
            ...this.items[index],
            totpSecret,
            isTwoFactorEnabled: true,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return updated;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn(undefined as unknown as TransactionClient);
    }
}
