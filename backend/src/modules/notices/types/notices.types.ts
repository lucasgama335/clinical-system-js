import type { notices } from '@/database/schema';

export type Notice = typeof notices.$inferSelect;
export type NoticeAudienceType = Notice['audienceType'];

export interface NoticeAudienceDepartment {
    id: string;
    name: string;
}

export interface NoticeAudienceUser {
    id: string;
    name: string;
    email: string;
}

export interface NoticeAudience {
    departments: NoticeAudienceDepartment[];
    users: NoticeAudienceUser[];
}

export interface AdminNotice extends Notice {
    audience: NoticeAudience;
    viewsCount: number;
}

export interface UserNotice {
    id: string;
    title: string;
    message: string;
    isBlocking: boolean;
    expiresAt: Date | null;
    createdAt: Date;
    viewedAt: Date | null;
}

export interface CreateNoticeInput {
    title: string;
    message: string;
    audienceType: NoticeAudienceType;
    departmentIds?: string[];
    userIds?: string[];
    isBlocking: boolean;
    isActive: boolean;
    expiresAt?: Date | null;
}

export interface UpdateNoticeInput {
    title?: string;
    message?: string;
    audienceType?: NoticeAudienceType;
    departmentIds?: string[];
    userIds?: string[];
    isBlocking?: boolean;
    isActive?: boolean;
    expiresAt?: Date | null;
}

export interface CreateNoticeDTO extends CreateNoticeInput {
    createdById: string;
}

export interface UpdateNoticeDTO extends UpdateNoticeInput {
    updatedById: string;
}

export interface NoticesListFilters {
    search?: string;
    isActive?: boolean;
    isBlocking?: boolean;
}

export interface NoticesListResponse {
    notices: AdminNotice[];
    total: number;
}

export type AudienceOptions = NoticeAudience;

export interface UpdateNoticeResult {
    notice: AdminNotice;
    previous: AdminNotice;
}
