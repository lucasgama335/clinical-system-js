import type { NoticesListParams } from '../types';

export const noticeKeys = {
    all: ['notices'] as const,
    lists: () => [...noticeKeys.all, 'admin', 'list'] as const,
    list: (params: NoticesListParams) => [...noticeKeys.lists(), params] as const,
    details: () => [...noticeKeys.all, 'admin', 'detail'] as const,
    detail: (id: string) => [...noticeKeys.details(), id] as const,
    audienceOptions: () => [...noticeKeys.all, 'audience-options'] as const,
    mine: () => [...noticeKeys.all, 'me'] as const,
};
