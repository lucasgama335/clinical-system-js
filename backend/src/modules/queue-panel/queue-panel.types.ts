import {
    queueCallEvents,
    queueTicketPriority,
    queueTicketStatus,
    queueTickets,
    serviceLocationKind,
    serviceLocations,
    tvDisplayDevices,
    tvDisplays,
    tvPatientDisplayMode,
    tvTheme,
} from '@/database/schema';

export type ServiceLocationKind = (typeof serviceLocationKind.enumValues)[number];
export type TvPatientDisplayMode = (typeof tvPatientDisplayMode.enumValues)[number];
export type TvTheme = (typeof tvTheme.enumValues)[number];
export type QueueTicketPriority = (typeof queueTicketPriority.enumValues)[number];
export type QueueTicketStatus = (typeof queueTicketStatus.enumValues)[number];

export type ServiceLocationRecord = typeof serviceLocations.$inferSelect;
export type TvDisplayRecord = typeof tvDisplays.$inferSelect;
export type TvDisplayDeviceRecord = typeof tvDisplayDevices.$inferSelect;
export type QueueTicketRecord = typeof queueTickets.$inferSelect;
export type QueueCallEventRecord = typeof queueCallEvents.$inferSelect;

export interface ServiceLocationLinkedUserSummary {
    id: string;
    name: string;
    email: string;
}

export interface ServiceLocationView extends ServiceLocationRecord {
    departmentName: string | null;
    linkedUsers: ServiceLocationLinkedUserSummary[];
}

export interface ServiceLocationUserOptionView {
    id: string;
    name: string;
    email: string;
    linkedLocationId: string | null;
    linkedLocationName: string | null;
}

export interface UserServiceLocationLinkView {
    locationId: string;
    locationName: string | null;
}

export interface CreateServiceLocationInput {
    name: string;
    code: string | null;
    kind: ServiceLocationKind;
    departmentId: string | null;
    isActive: boolean;
    displayOrder: number;
}

export interface UpdateServiceLocationInput {
    name?: string;
    code?: string | null;
    kind?: ServiceLocationKind;
    departmentId?: string | null;
    isActive?: boolean;
    displayOrder?: number;
}

export interface TvDisplayView extends TvDisplayRecord {
    departmentIds: string[];
    locationIds: string[];
    activeDevicesCount: number;
}

export interface TvDisplayDeviceView {
    id: string;
    tvDisplayId: string;
    label: string | null;
    ipAddress: string | null;
    userAgent: string | null;
    lastSeenAt: Date | null;
    revokedAt: Date | null;
    pairedById: string | null;
    pairedByName: string | null;
    createdAt: Date;
}

export interface CreateTvDisplayInput {
    name: string;
    description: string | null;
    patientDisplayMode: TvPatientDisplayMode;
    showProfessionalName: boolean;
    showUpcomingQueue: boolean;
    soundEnabled: boolean;
    ttsEnabled: boolean;
    theme: TvTheme;
    footerMessage: string | null;
    isActive: boolean;
    departmentIds: string[];
    locationIds: string[];
}

export interface UpdateTvDisplayInput {
    name?: string;
    description?: string | null;
    patientDisplayMode?: TvPatientDisplayMode;
    showProfessionalName?: boolean;
    showUpcomingQueue?: boolean;
    soundEnabled?: boolean;
    ttsEnabled?: boolean;
    theme?: TvTheme;
    footerMessage?: string | null;
    isActive?: boolean;
    departmentIds?: string[];
    locationIds?: string[];
}

export type QueueTicketView = QueueTicketRecord;

export interface QueueTicketSummary {
    id: string;
    ticketCode: string;
    priority: QueueTicketPriority;
    status: QueueTicketStatus;
    callCount: number;
    locationName: string | null;
}

export interface QueueTicketListFilters {
    clinicDate: string;
    status?: QueueTicketStatus;
    departmentId?: string;
    professionalId?: string;
}

export interface IssueQueueTicketInput {
    appointmentId: string | null;
    patientId: string | null;
    patientName: string | null;
    priority: QueueTicketPriority;
    departmentId: string | null;
    professionalId: string | null;
}

export interface TvPanelNestedConfig {
    id: string;
    name: string;
    patientDisplayMode: TvPatientDisplayMode;
    showProfessionalName: boolean;
    showUpcomingQueue: boolean;
    soundEnabled: boolean;
    ttsEnabled: boolean;
    theme: TvTheme;
    footerMessage: string | null;
    isActive: boolean;
}

export interface TvPanelCallItem {
    id: string;
    ticketCode: string;
    priority: QueueTicketPriority;
    patientLabel: string | null;
    locationName: string | null;
    professionalName: string | null;
    callCount: number;
    calledAt: string;
    isRecall: boolean;
}

export interface TvPanelUpcomingItem {
    id: string;
    ticketCode: string;
    priority: QueueTicketPriority;
    patientLabel: string | null;
}

export interface TvPanelSnapshot {
    panel: TvPanelNestedConfig;
    clinicDate: string;
    serverTime: string;
    currentCall: TvPanelCallItem | null;
    recentCalls: TvPanelCallItem[];
    upcomingQueue: TvPanelUpcomingItem[];
}

export interface TvPairingRequestResult {
    pairingId: string;
    pairingCode: string;
    expiresAt: string;
}

export interface TvPairingStatusResult {
    status: 'pending' | 'approved' | 'expired';
}
