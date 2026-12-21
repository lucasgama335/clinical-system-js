export interface PaginationMeta {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface CursorPaginationMeta {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
}
