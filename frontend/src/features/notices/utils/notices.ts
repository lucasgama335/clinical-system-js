import type { ApiNotice, ApiUserNotice } from '../types';

export type NoticeStatus = 'active' | 'inactive' | 'expired';

export const NOTICE_STATUS_LABELS: Record<NoticeStatus, string> = {
    active: 'Ativo',
    inactive: 'Inativo',
    expired: 'Expirado',
};

export function getNoticeStatus(
    notice: Pick<ApiNotice, 'isActive' | 'expiresAt'>,
    now = new Date(),
): NoticeStatus {
    if (!notice.isActive) return 'inactive';
    if (notice.expiresAt) {
        const expiresAt = new Date(notice.expiresAt);
        if (!Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= now.getTime()) {
            return 'expired';
        }
    }
    return 'active';
}

export function describeNoticeAudience(
    notice: Pick<ApiNotice, 'audienceType' | 'audience'>,
): string {
    if (notice.audienceType === 'all') {
        return 'Todos os usuários';
    }

    if (notice.audienceType === 'departments') {
        const names = notice.audience.departments.map((department) => department.name);
        if (names.length === 0) return 'Nenhum departamento selecionado';
        if (names.length === 1) return names[0]!;
        if (names.length === 2) return names.join(', ');
        return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
    }

    const names = notice.audience.users.map((user) => user.name);
    if (names.length === 0) return 'Nenhum usuário selecionado';
    if (names.length === 1) return names[0]!;
    if (names.length === 2) return names.join(', ');
    return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

export function splitUserNotices(notices: readonly ApiUserNotice[]) {
    const pendingBlocking: ApiUserNotice[] = [];
    const unread: ApiUserNotice[] = [];
    const viewed: ApiUserNotice[] = [];

    for (const notice of notices) {
        if (notice.isBlocking && !notice.viewedAt) {
            pendingBlocking.push(notice);
        } else if (!notice.viewedAt) {
            unread.push(notice);
        } else {
            viewed.push(notice);
        }
    }

    pendingBlocking.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );

    return { pendingBlocking, unread, viewed };
}

export function toDateTimeLocalValue(iso: string | null): string {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocalValue(value: string): string | null {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
}
