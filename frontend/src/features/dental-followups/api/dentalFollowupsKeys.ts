export const dentalFollowupsKeys = {
    all: ['dental-followups'] as const,
    board: (filters: {
        patient?: string;
        treatment?: string;
        laboratory?: string;
        overdue?: boolean;
    }) => [...dentalFollowupsKeys.all, 'board', filters] as const,
    options: () => [...dentalFollowupsKeys.all, 'options'] as const,
    mySummary: () => [...dentalFollowupsKeys.all, 'summary', 'me'] as const,
    details: () => [...dentalFollowupsKeys.all, 'detail'] as const,
    detail: (id: string) => [...dentalFollowupsKeys.all, 'detail', id] as const,
};
