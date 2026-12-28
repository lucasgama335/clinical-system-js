import { patientKeys } from '@/features/patients/api/patientKeys';
import { patientDetailResponseSchema } from '@/features/patients/schemas/patientResponseSchemas';
import { apiClient } from '@/shared/api/httpClient';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientCommunicationConsentPolicyResponseSchema,
    whatsappAutomationRuleResponseSchema,
    whatsappAutomationRulesResponseSchema,
    whatsappCampaignEstimateResponseSchema,
    whatsappCampaignResponseSchema,
    whatsappCampaignsResponseSchema,
    whatsappConnectionStatusResponseSchema,
    whatsappFilterOptionsResponseSchema,
    whatsappMessagesResponseSchema,
    whatsappMetricsSummarySchema,
    whatsappSessionViewSchema,
    whatsappTemplatePreviewResponseSchema,
    whatsappTemplatesResponseSchema,
    whatsappTemplateValidationResponseSchema,
    whatsappTestMessageResponseSchema,
    type WhatsappAppointmentType,
    type WhatsappAutomationTrigger,
    type WhatsappBusinessHours,
    type WhatsappCampaignFilters,
} from '../schemas/whatsappResponseSchemas';
import { whatsappKeys } from './whatsappKeys';

export { whatsappKeys };

const SESSION_FAST_POLL_MS = 2_000;
const SESSION_SLOW_POLL_MS = 15_000;

export function useWhatsAppSession(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.session(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/session');
            return whatsappSessionViewSchema.parse(data);
        },
        enabled,
        staleTime: 0,
        refetchOnWindowFocus: true,
        refetchInterval: (query) => {
            const status = query.state.data?.status;
            return status === 'initializing' ||
                status === 'qr_ready' ||
                status === 'authenticated'
                ? SESSION_FAST_POLL_MS
                : SESSION_SLOW_POLL_MS;
        },
    });
}

export function useWhatsAppConnectionStatus(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.connectionStatus(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/session/status');
            return whatsappConnectionStatusResponseSchema.parse(data);
        },
        enabled,
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        refetchInterval: 30_000,
    });
}

function useSessionMutation<TVariables>(
    mutationFn: (variables: TVariables) => Promise<{ data: unknown }>,
) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (variables: TVariables) => {
            const { data } = await mutationFn(variables);
            return whatsappSessionViewSchema.parse(data);
        },
        onSuccess: (session) => {
            queryClient.setQueryData(whatsappKeys.session(), session);
        },
    });
}

export function useConnectWhatsApp() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<unknown>('/whatsapp/session/connect');
            return whatsappSessionViewSchema.parse(data);
        },
        onSuccess: (session) => {
            // A API só registra o comando; o worker muda o status para "initializing" no próximo ciclo.
            // Reflete isso imediatamente na UI para não exibir os botões de uma sessão desconectada
            // enquanto a conexão é preparada.
            const shouldShowInitializing =
                (session.status === 'disconnected' || session.status === 'error') &&
                session.desiredState === 'running';
            queryClient.setQueryData(whatsappKeys.session(), {
                ...session,
                ...(shouldShowInitializing
                    ? { status: 'initializing' as const, qrCode: null, qrExpiresAt: null }
                    : {}),
            });
        },
    });
}

export function usePauseWhatsApp() {
    return useSessionMutation<{ reason?: string }>((payload) =>
        apiClient.post('/whatsapp/session/pause', payload ?? {}),
    );
}

export function useResumeWhatsApp() {
    return useSessionMutation<void>(() => apiClient.post('/whatsapp/session/resume'));
}

export function useLogoutWhatsApp() {
    return useSessionMutation<void>(() => apiClient.post('/whatsapp/session/logout'));
}

export interface UpdateWhatsAppSettingsPayload {
    dailyLimit?: number | null;
    hourlyLimit?: number;
    dailyRecommendationLimit?: number | null;
    dailyRecallLimit?: number | null;
    minDelaySeconds?: number;
    maxDelaySeconds?: number;
    batchPauseEveryMin?: number;
    batchPauseEveryMax?: number;
    batchPauseMinutesMin?: number;
    batchPauseMinutesMax?: number;
    businessHours?: WhatsappBusinessHours;
    footerText?: string | null;
    clinicDisplayName?: string | null;
    clinicContactPhone?: string | null;
    googleReviewUrl?: string | null;
    passiveOptOutEnabled?: boolean;
}

export function useUpdateWhatsAppSettings() {
    return useSessionMutation<UpdateWhatsAppSettingsPayload>((payload) =>
        apiClient.patch('/whatsapp/session/settings', payload),
    );
}

export function usePatientCommunicationConsentPolicy(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.patientConsentPolicy(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/communication-consent-policy');
            return patientCommunicationConsentPolicyResponseSchema.parse(data).policy;
        },
        enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export interface SendWhatsAppTestMessagePayload {
    phone: string;
    message?: string;
}

export function useSendTestMessage() {
    return useMutation({
        mutationFn: async (payload: SendWhatsAppTestMessagePayload) => {
            const { data } = await apiClient.post<unknown>(
                '/whatsapp/session/test-message',
                payload,
            );
            return whatsappTestMessageResponseSchema.parse(data);
        },
    });
}

export function useWhatsAppTemplates(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.templates(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/templates');
            return whatsappTemplatesResponseSchema.parse(data).templates;
        },
        enabled,
        staleTime: 60 * 1000,
    });
}

export function useWhatsAppAutomationRules(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.automationRules(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/automation-rules');
            return whatsappAutomationRulesResponseSchema.parse(data).rules;
        },
        enabled,
        staleTime: 30 * 1000,
    });
}

export interface SaveAutomationRulePayload {
    name: string;
    trigger: WhatsappAutomationTrigger;
    category: 'alert' | 'recommendation';
    offsetMinutes: number;
    templateId: string;
    departmentIds: string[] | null;
    professionalIds: string[] | null;
    appointmentTypes: WhatsappAppointmentType[] | null;
    isActive: boolean;
}

export function useWhatsAppFilterOptions(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.filterOptions(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/options');
            return whatsappFilterOptionsResponseSchema.parse(data);
        },
        enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useCreateAutomationRule() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveAutomationRulePayload) => {
            const { data } = await apiClient.post<unknown>('/whatsapp/automation-rules', payload);
            return whatsappAutomationRuleResponseSchema.parse(data).rule;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.automationRules() });
        },
    });
}

export type UpdateAutomationRulePayload = Partial<SaveAutomationRulePayload>;

export function useUpdateAutomationRule() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateAutomationRulePayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/whatsapp/automation-rules/${id}`,
                payload,
            );
            return whatsappAutomationRuleResponseSchema.parse(data).rule;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.automationRules() });
        },
    });
}

export function useDeleteAutomationRule() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/whatsapp/automation-rules/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.automationRules() });
        },
    });
}

export interface SaveWhatsAppTemplatePayload {
    slug?: string;
    name: string;
    category: 'alert' | 'recommendation' | 'recall';
    variants: string[];
    guardianVariants: string[];
    emailSubject: string | null;
    emailHtmlBody: string | null;
    isActive: boolean;
}

export interface ValidateWhatsAppTemplatePayload {
    variants: string[];
    guardianVariants: string[];
    emailSubject: string | null;
    emailHtmlBody: string | null;
}

export function useValidateWhatsAppTemplate() {
    return useMutation({
        mutationFn: async (payload: ValidateWhatsAppTemplatePayload) => {
            const { data } = await apiClient.post<unknown>('/whatsapp/templates/validate', payload);
            return whatsappTemplateValidationResponseSchema.parse(data);
        },
    });
}

export function useCreateWhatsAppTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveWhatsAppTemplatePayload & { slug: string }) => {
            const { data } = await apiClient.post<unknown>('/whatsapp/templates', payload);
            return data as { template: unknown };
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
        },
    });
}

export function useUpdateWhatsAppTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: Omit<SaveWhatsAppTemplatePayload, 'slug'>;
        }) => {
            await apiClient.patch(`/whatsapp/templates/${id}`, payload);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
        },
    });
}

export function useDeleteWhatsAppTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/whatsapp/templates/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.templates() });
        },
    });
}

export function usePreviewWhatsAppTemplate() {
    return useMutation({
        mutationFn: async (id: string) => {
            const { data } = await apiClient.post<unknown>(`/whatsapp/templates/${id}/preview`, {});
            return whatsappTemplatePreviewResponseSchema.parse(data);
        },
    });
}

export function useWhatsAppCampaigns(enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.campaigns(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/campaigns');
            return whatsappCampaignsResponseSchema.parse(data).campaigns;
        },
        enabled,
        staleTime: 15 * 1000,
    });
}

export interface EstimateWhatsAppCampaignPayload {
    category: 'recommendation' | 'recall';
    filters: WhatsappCampaignFilters;
}

export function useEstimateWhatsAppCampaign() {
    return useMutation({
        mutationFn: async (payload: EstimateWhatsAppCampaignPayload) => {
            const { data } = await apiClient.post<unknown>('/whatsapp/campaigns/estimate', payload);
            return whatsappCampaignEstimateResponseSchema.parse(data);
        },
    });
}

export interface SaveWhatsAppCampaignPayload {
    name: string;
    category: 'recommendation' | 'recall';
    templateId: string;
    filters: WhatsappCampaignFilters;
    maxRecipients: number;
}

export function useCreateWhatsAppCampaign() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveWhatsAppCampaignPayload) => {
            const { data } = await apiClient.post<unknown>('/whatsapp/campaigns', payload);
            return whatsappCampaignResponseSchema.parse(data).campaign;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.campaigns() });
        },
    });
}

export function useWhatsAppCampaignAction() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            action,
        }: {
            id: string;
            action: 'start' | 'pause' | 'cancel';
        }) => {
            const { data } = await apiClient.post<unknown>(
                `/whatsapp/campaigns/${id}/${action}`,
                {},
            );
            return whatsappCampaignResponseSchema.parse(data).campaign;
        },
        onSuccess: (campaign) => {
            queryClient.setQueryData(whatsappKeys.campaigns(), (previous: unknown) => {
                if (!Array.isArray(previous)) return previous;
                return previous.map((item) =>
                    (item as { id?: string }).id === campaign.id ? campaign : item,
                );
            });
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.campaigns() });
        },
    });
}

export interface WhatsAppMessagesQuery {
    page: number;
    limit?: number;
    status?: string;
    category?: string;
    patientId?: string;
    campaignId?: string;
    from?: string;
    to?: string;
}

export function useWhatsAppMessages(params: WhatsAppMessagesQuery, enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.messages(params as unknown as Record<string, unknown>),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/messages', { params });
            return whatsappMessagesResponseSchema.parse(data);
        },
        enabled,
        staleTime: 10 * 1000,
    });
}

export function useCancelWhatsAppMessage() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.post(`/whatsapp/messages/${id}/cancel`, {});
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.messagesAll() });
            void queryClient.invalidateQueries({ queryKey: whatsappKeys.metricsAll() });
        },
    });
}

export interface WhatsAppMetricsQuery {
    from?: string;
    to?: string;
}

export function useWhatsAppMetricsSummary(params: WhatsAppMetricsQuery, enabled = true) {
    return useQuery({
        queryKey: whatsappKeys.metrics(params as Record<string, unknown>),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/whatsapp/metrics/summary', { params });
            return whatsappMetricsSummarySchema.parse(data);
        },
        enabled,
        staleTime: 30 * 1000,
    });
}

export interface UpdatePatientWhatsappConsentPayload {
    patientId: string;
    whatsappOptIn: boolean;
    whatsappConsentVersion?: string;
}

export function useUpdatePatientWhatsappConsent() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ patientId, ...body }: UpdatePatientWhatsappConsentPayload) => {
            const { data } = await apiClient.patch<unknown>(`/patients/${patientId}`, body);
            return patientDetailResponseSchema.parse(data).patient;
        },
        onSuccess: (_patient, variables) => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.detail(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
        },
    });
}
