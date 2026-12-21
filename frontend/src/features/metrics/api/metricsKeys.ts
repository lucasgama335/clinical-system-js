export const metricsKeys = {
    all: ['metrics'] as const,
    overviews: () => [...metricsKeys.all, 'overview'] as const,
    overview: (params: object) => [...metricsKeys.overviews(), params] as const,
    rankings: () => [...metricsKeys.all, 'rankings'] as const,
    ranking: (kind: 'professionals' | 'departments', params: object) =>
        [...metricsKeys.rankings(), kind, params] as const,
    inactive: () => [...metricsKeys.all, 'inactive-patients'] as const,
    inactiveSummary: (params: object) => [...metricsKeys.inactive(), 'summary', params] as const,
    inactiveList: (params: object) => [...metricsKeys.inactive(), 'list', params] as const,
};
