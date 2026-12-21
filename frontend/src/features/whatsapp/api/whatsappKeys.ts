export const whatsappKeys = {
    all: ['whatsapp'] as const,
    session: () => [...whatsappKeys.all, 'session'] as const,
    connectionStatus: () => [...whatsappKeys.all, 'connection-status'] as const,
    patientConsentPolicy: () => [...whatsappKeys.all, 'patient-consent-policy'] as const,
    templates: () => [...whatsappKeys.all, 'templates'] as const,
    automationRules: () => [...whatsappKeys.all, 'automation-rules'] as const,
    campaigns: () => [...whatsappKeys.all, 'campaigns'] as const,
    messagesAll: () => [...whatsappKeys.all, 'messages'] as const,
    messages: (params: Record<string, unknown>) => [...whatsappKeys.messagesAll(), params] as const,
    metricsAll: () => [...whatsappKeys.all, 'metrics'] as const,
    metrics: (params: Record<string, unknown>) => [...whatsappKeys.metricsAll(), params] as const,
    filterOptions: () => [...whatsappKeys.all, 'filter-options'] as const,
};
