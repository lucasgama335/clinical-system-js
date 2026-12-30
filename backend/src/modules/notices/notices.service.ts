import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { AdminNotice, AudienceOptions, CreateNoticeInput, NoticesListFilters, UpdateNoticeInput, UserNotice } from './types/notices.types';
import type { INoticesRepository } from './notices.repository';
import type { INoticesBlockingCacheInvalidator } from './providers/notices-blocking.provider';

const uniqueIds = (ids: string[] | undefined): string[] => [...new Set(ids ?? [])];

const normalizeExpiration = (value: Date | null | undefined): Date | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    return Number.isNaN(value.getTime()) ? undefined : value;
};

const sameIdSet = (left: string[], right: string[]): boolean => {
    if (left.length !== right.length) return false;
    const rightSet = new Set(right);
    return left.every((id) => rightSet.has(id));
};

export class NoticesService {
    constructor(
        private readonly noticesRepository: INoticesRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly now: () => Date = () => new Date(),
        private readonly blockingCache?: INoticesBlockingCacheInvalidator,
    ) {}

    private assertFutureExpiration(expiresAt: Date | null | undefined): void {
        if (expiresAt === undefined) return;
        if (expiresAt === null) return;
        if (Number.isNaN(expiresAt.getTime())) {
            throw new AppError('Informe uma data e hora de expiração válidas.', 400);
        }
        if (expiresAt.getTime() <= this.now().getTime()) {
            throw new AppError('A data de expiração deve ser futura.', 400);
        }
    }

    private async resolveAudience(
        audienceType: 'all' | 'departments' | 'users',
        departmentIdsInput: string[] | undefined,
        userIdsInput: string[] | undefined,
    ): Promise<{ departmentIds: string[]; userIds: string[] }> {
        if (audienceType === 'all') {
            return { departmentIds: [], userIds: [] };
        }

        if (audienceType === 'departments') {
            const departmentIds = uniqueIds(departmentIdsInput);
            if (departmentIds.length === 0) {
                throw new AppError('Selecione ao menos um departamento.', 400);
            }
            const existing = await this.noticesRepository.findExistingDepartmentIds(departmentIds);
            if (existing.length !== departmentIds.length) {
                throw new AppError('Um ou mais departamentos informados são inválidos ou não existem.', 400);
            }
            return { departmentIds, userIds: [] };
        }

        const userIds = uniqueIds(userIdsInput);
        if (userIds.length === 0) {
            throw new AppError('Selecione ao menos um usuário.', 400);
        }
        const existing = await this.noticesRepository.findExistingUserIds(userIds);
        if (existing.length !== userIds.length) {
            throw new AppError('Um ou mais usuários informados são inválidos ou não existem.', 400);
        }
        return { departmentIds: [], userIds };
    }

    async list(page: number, limit: number, filters?: NoticesListFilters) {
        const { notices, total } = await this.noticesRepository.findMany(page, limit, filters);
        const totalPages = Math.ceil(total / limit) || 1;

        return {
            notices,
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    }

    async show(id: string): Promise<AdminNotice> {
        const notice = await this.noticesRepository.findById(id);
        if (!notice) {
            throw new AppError('Aviso não encontrado em nossa base de dados.', 404);
        }
        return notice;
    }

    async audienceOptions(): Promise<AudienceOptions> {
        return this.noticesRepository.listAudienceOptions();
    }

    async create(data: CreateNoticeInput, actorId: string): Promise<AdminNotice> {
        assertActorId(actorId);
        const expiresAt = normalizeExpiration(data.expiresAt ?? null);
        this.assertFutureExpiration(expiresAt);

        const audience = await this.resolveAudience(data.audienceType, data.departmentIds, data.userIds);

        const created = await this.noticesRepository.transaction(async (tx) => {
            const notice = await this.noticesRepository.create(
                {
                    title: data.title,
                    message: data.message,
                    audienceType: data.audienceType,
                    departmentIds: audience.departmentIds,
                    userIds: audience.userIds,
                    isBlocking: data.isBlocking,
                    isActive: data.isActive,
                    expiresAt: expiresAt ?? null,
                    createdById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.NOTICE_CREATED,
                    entityType: 'notice',
                    entityId: notice.id,
                    metadata: {
                        audienceType: notice.audienceType,
                        isBlocking: notice.isBlocking,
                        isActive: notice.isActive,
                        departmentIds: audience.departmentIds,
                        userIds: audience.userIds,
                    },
                },
                tx,
            );

            return notice;
        });

        await this.blockingCache?.invalidateAll();
        return created;
    }

    async update(id: string, data: UpdateNoticeInput, actorId: string): Promise<AdminNotice> {
        assertActorId(actorId);

        const existing = await this.noticesRepository.findById(id);
        if (!existing) {
            throw new AppError('Aviso não encontrado em nossa base de dados.', 404);
        }

        if (data.expiresAt !== undefined) {
            this.assertFutureExpiration(normalizeExpiration(data.expiresAt));
        }

        const nextTitle = data.title ?? existing.title;
        const nextMessage = data.message ?? existing.message;
        const nextAudienceType = data.audienceType ?? existing.audienceType;
        const nextIsBlocking = data.isBlocking ?? existing.isBlocking;
        const nextIsActive = data.isActive ?? existing.isActive;
        const nextExpiresAt = data.expiresAt !== undefined ? (normalizeExpiration(data.expiresAt) ?? null) : existing.expiresAt;

        const currentDepartmentIds = existing.audience.departments.map((department) => department.id);
        const currentUserIds = existing.audience.users.map((user) => user.id);
        const incomingDepartmentIds = nextAudienceType === 'departments' ? uniqueIds(data.departmentIds ?? currentDepartmentIds) : [];
        const incomingUserIds = nextAudienceType === 'users' ? uniqueIds(data.userIds ?? currentUserIds) : [];

        const audience = await this.resolveAudience(nextAudienceType, incomingDepartmentIds, incomingUserIds);

        const titleChanged = nextTitle !== existing.title;
        const messageChanged = nextMessage !== existing.message;
        const blockingChanged = nextIsBlocking !== existing.isBlocking;
        const activeChanged = nextIsActive !== existing.isActive;
        const expiresChanged = (nextExpiresAt?.getTime() ?? null) !== (existing.expiresAt?.getTime() ?? null);
        const audienceChanged =
            nextAudienceType !== existing.audienceType || !sameIdSet(audience.departmentIds, currentDepartmentIds) || !sameIdSet(audience.userIds, currentUserIds);

        if (!titleChanged && !messageChanged && !blockingChanged && !activeChanged && !expiresChanged && !audienceChanged) {
            return existing;
        }

        const resetViews = titleChanged || messageChanged || blockingChanged || audienceChanged;
        const changedFields: string[] = [];
        if (titleChanged) changedFields.push('title');
        if (messageChanged) changedFields.push('message');
        if (blockingChanged) changedFields.push('isBlocking');
        if (activeChanged) changedFields.push('isActive');
        if (expiresChanged) changedFields.push('expiresAt');
        if (audienceChanged) changedFields.push('audience');

        const updated = await this.noticesRepository.transaction(async (tx) => {
            const notice = await this.noticesRepository.update(
                id,
                {
                    ...(titleChanged ? { title: nextTitle } : {}),
                    ...(messageChanged ? { message: nextMessage } : {}),
                    ...(audienceChanged
                        ? {
                              audienceType: nextAudienceType,
                              departmentIds: audience.departmentIds,
                              userIds: audience.userIds,
                          }
                        : {}),
                    ...(blockingChanged ? { isBlocking: nextIsBlocking } : {}),
                    ...(activeChanged ? { isActive: nextIsActive } : {}),
                    ...(expiresChanged ? { expiresAt: nextExpiresAt } : {}),
                    updatedById: actorId,
                },
                { resetViews },
                tx,
            );

            if (!notice) {
                throw new AppError('Aviso não encontrado em nossa base de dados.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.NOTICE_UPDATED,
                    entityType: 'notice',
                    entityId: id,
                    metadata: {
                        changedFields,
                        viewsReset: resetViews,
                    },
                },
                tx,
            );

            return notice;
        });

        await this.blockingCache?.invalidateAll();
        return updated;
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        const existing = await this.noticesRepository.findById(id);
        if (!existing) {
            throw new AppError('Aviso não encontrado em nossa base de dados.', 404);
        }

        await this.noticesRepository.transaction(async (tx) => {
            await this.noticesRepository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.NOTICE_DELETED,
                    entityType: 'notice',
                    entityId: id,
                    metadata: {
                        viewCount: existing.viewsCount,
                    },
                },
                tx,
            );
        });

        await this.blockingCache?.invalidateAll();
    }

    async listMine(userId: string): Promise<UserNotice[]> {
        assertActorId(userId);
        const notices = await this.noticesRepository.findVisibleForUser(userId);

        const pendingBlocking = notices.filter((notice) => notice.isBlocking && !notice.viewedAt).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        const others = notices.filter((notice) => !(notice.isBlocking && !notice.viewedAt));

        return [...pendingBlocking, ...others];
    }

    async markMineViewed(id: string, userId: string): Promise<UserNotice> {
        assertActorId(userId);

        const visible = await this.noticesRepository.findVisibleByIdForUser(id, userId);
        if (!visible) {
            throw new AppError('Aviso não encontrado ou indisponível.', 404);
        }
        if (visible.viewedAt) {
            return visible;
        }

        const updated = await this.noticesRepository.markViewed(id, userId);
        if (!updated) {
            throw new AppError('Aviso não encontrado ou indisponível.', 404);
        }
        await this.blockingCache?.invalidateUser(userId);
        return updated;
    }
}
