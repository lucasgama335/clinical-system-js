import type { TransactionClient } from '@/database';
import type { INoticesRepository } from '../../notices.repository';
import type { AdminNotice, AudienceOptions, CreateNoticeDTO, NoticesListFilters, NoticesListResponse, UpdateNoticeDTO, UserNotice } from '../../types/notices.types';

export class InMemoryNoticesRepository implements INoticesRepository {
    public items: AdminNotice[] = [];
    public views = new Map<string, Map<string, Date>>();
    public validDepartmentIds = new Set<string>();
    public validUserIds = new Set<string>();
    public userDepartmentIds = new Map<string, string[]>();
    public departmentNames = new Map<string, string>();
    public userSummaries = new Map<string, { name: string; email: string }>();
    public now: () => Date = () => new Date();
    private sequence = 0;

    private withViews(notice: AdminNotice): AdminNotice {
        return {
            ...notice,
            viewsCount: this.views.get(notice.id)?.size ?? 0,
        };
    }

    private isVisibleTo(notice: AdminNotice, userId: string, now: Date): boolean {
        if (!notice.isActive) return false;
        if (notice.expiresAt && notice.expiresAt.getTime() <= now.getTime()) return false;
        if (notice.audienceType === 'all') return true;
        if (notice.audienceType === 'departments') {
            const userDepartments = this.userDepartmentIds.get(userId) ?? [];
            const noticeDepartments = notice.audience.departments.map((item) => item.id);
            return noticeDepartments.some((departmentId) => userDepartments.includes(departmentId));
        }
        return notice.audience.users.some((item) => item.id === userId);
    }

    private toUserNotice(notice: AdminNotice, userId: string): UserNotice {
        return {
            id: notice.id,
            title: notice.title,
            message: notice.message,
            isBlocking: notice.isBlocking,
            expiresAt: notice.expiresAt,
            createdAt: notice.createdAt,
            viewedAt: this.views.get(notice.id)?.get(userId) ?? null,
        };
    }

    async findMany(page: number, limit: number, filters?: NoticesListFilters): Promise<NoticesListResponse> {
        let filtered = [...this.items].reverse();

        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((notice) => notice.title.toLowerCase().includes(term) || notice.message.toLowerCase().includes(term));
        }
        if (filters?.isActive !== undefined) {
            filtered = filtered.filter((notice) => notice.isActive === filters.isActive);
        }
        if (filters?.isBlocking !== undefined) {
            filtered = filtered.filter((notice) => notice.isBlocking === filters.isBlocking);
        }

        const total = filtered.length;
        const start = (page - 1) * limit;
        return {
            notices: filtered.slice(start, start + limit).map((notice) => this.withViews(notice)),
            total,
        };
    }

    async findById(id: string): Promise<AdminNotice | null> {
        const notice = this.items.find((item) => item.id === id);
        return notice ? this.withViews(notice) : null;
    }

    async create(data: CreateNoticeDTO): Promise<AdminNotice> {
        const now = new Date(Date.now() + this.sequence);
        const notice: AdminNotice = {
            id: `notice-${++this.sequence}`,
            title: data.title,
            message: data.message,
            audienceType: data.audienceType,
            isBlocking: data.isBlocking,
            isActive: data.isActive,
            expiresAt: data.expiresAt ?? null,
            createdById: data.createdById,
            updatedById: null,
            createdAt: now,
            updatedAt: now,
            audience: {
                departments:
                    data.audienceType === 'departments'
                        ? (data.departmentIds ?? []).map((id) => ({
                              id,
                              name: this.departmentNames.get(id) ?? id,
                          }))
                        : [],
                users:
                    data.audienceType === 'users'
                        ? (data.userIds ?? []).map((id) => ({
                              id,
                              name: this.userSummaries.get(id)?.name ?? id,
                              email: this.userSummaries.get(id)?.email ?? `${id}@teste.local`,
                          }))
                        : [],
            },
            viewsCount: 0,
        };
        this.items.push(notice);
        return this.withViews(notice);
    }

    async update(id: string, data: UpdateNoticeDTO, options: { resetViews: boolean }): Promise<AdminNotice | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;

        const current = this.items[index]!;
        let audience = current.audience;
        if (data.audienceType !== undefined) {
            audience = {
                departments:
                    data.audienceType === 'departments'
                        ? (data.departmentIds ?? []).map((departmentId) => ({
                              id: departmentId,
                              name: this.departmentNames.get(departmentId) ?? departmentId,
                          }))
                        : [],
                users:
                    data.audienceType === 'users'
                        ? (data.userIds ?? []).map((userId) => ({
                              id: userId,
                              name: this.userSummaries.get(userId)?.name ?? userId,
                              email: this.userSummaries.get(userId)?.email ?? `${userId}@teste.local`,
                          }))
                        : [],
            };
        }

        const updated: AdminNotice = {
            ...current,
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.message !== undefined ? { message: data.message } : {}),
            ...(data.audienceType !== undefined ? { audienceType: data.audienceType } : {}),
            ...(data.isBlocking !== undefined ? { isBlocking: data.isBlocking } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
            audience,
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };

        if (options.resetViews) {
            this.views.delete(id);
        }

        this.items[index] = updated;
        return this.withViews(updated);
    }

    async delete(id: string): Promise<void> {
        this.items = this.items.filter((item) => item.id !== id);
        this.views.delete(id);
    }

    async findVisibleForUser(userId: string): Promise<UserNotice[]> {
        const now = this.now();
        return [...this.items]
            .filter((notice) => this.isVisibleTo(notice, userId, now))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map((notice) => this.toUserNotice(notice, userId));
    }

    async findVisibleByIdForUser(id: string, userId: string): Promise<UserNotice | null> {
        const now = this.now();
        const notice = this.items.find((item) => item.id === id);
        if (!notice || !this.isVisibleTo(notice, userId, now)) return null;
        return this.toUserNotice(notice, userId);
    }

    async markViewed(id: string, userId: string): Promise<UserNotice | null> {
        const visible = await this.findVisibleByIdForUser(id, userId);
        if (!visible) return null;
        const map = this.views.get(id) ?? new Map<string, Date>();
        if (!map.has(userId)) {
            map.set(userId, new Date());
        }
        this.views.set(id, map);
        return this.findVisibleByIdForUser(id, userId);
    }

    async hasPendingBlockingNotice(userId: string): Promise<boolean> {
        const now = this.now();
        return this.items.some((notice) => notice.isBlocking && this.isVisibleTo(notice, userId, now) && !this.views.get(notice.id)?.has(userId));
    }

    async listAudienceOptions(): Promise<AudienceOptions> {
        return {
            departments: [...this.departmentNames.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
            users: [...this.userSummaries.entries()].map(([id, summary]) => ({ id, ...summary })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        };
    }

    async findExistingDepartmentIds(ids: string[]): Promise<string[]> {
        return ids.filter((id) => this.validDepartmentIds.has(id));
    }

    async findExistingUserIds(ids: string[]): Promise<string[]> {
        return ids.filter((id) => this.validUserIds.has(id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn(this as unknown as TransactionClient);
    }
}
