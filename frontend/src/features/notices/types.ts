import type { PaginationMeta } from '@/shared/types/pagination';

export type NoticeAudienceType = 'all' | 'departments' | 'users';

export interface NoticeAudienceDepartment {
    id: string;
    name: string;
}

export interface NoticeAudienceUser {
    id: string;
    name: string;
    email: string;
}

export interface ApiNotice {
    id: string;
    title: string;
    message: string;
    audienceType: NoticeAudienceType;
    isBlocking: boolean;
    isActive: boolean;
    expiresAt: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
    audience: {
        departments: NoticeAudienceDepartment[];
        users: NoticeAudienceUser[];
    };
    viewsCount: number;
}

export interface ApiUserNotice {
    id: string;
    title: string;
    message: string;
    isBlocking: boolean;
    expiresAt: string | null;
    createdAt: string;
    viewedAt: string | null;
}

export interface NoticesListParams {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
    isBlocking?: boolean;
}

export interface PaginatedNoticesResponse {
    notices: ApiNotice[];
    meta: PaginationMeta;
}

export interface NoticeAudienceOptions {
    departments: NoticeAudienceDepartment[];
    users: NoticeAudienceUser[];
}

export interface CreateNoticePayload {
    title: string;
    message: string;
    audienceType: NoticeAudienceType;
    departmentIds?: string[];
    userIds?: string[];
    isBlocking: boolean;
    isActive: boolean;
    expiresAt: string | null;
}

export type UpdateNoticePayload = Partial<CreateNoticePayload>;
