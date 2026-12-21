export type ServiceLocationKind = 'office' | 'counter' | 'exam_room' | 'triage' | 'procedure_room';

export interface ServiceLocationLinkedUser {
    id: string;
    name: string;
    email: string;
}

export interface ApiServiceLocation {
    id: string;
    name: string;
    code: string | null;
    kind: ServiceLocationKind;
    departmentId: string | null;
    departmentName: string | null;
    isActive: boolean;
    displayOrder: number;
    linkedUsers: ServiceLocationLinkedUser[];
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ServiceLocationUserOption {
    id: string;
    name: string;
    email: string;
    linkedLocationId: string | null;
    linkedLocationName: string | null;
}

export interface SaveServiceLocationPayload {
    name: string;
    code: string | null;
    kind: ServiceLocationKind;
    isActive: boolean;
    displayOrder: number;
}

export type TvPatientDisplayMode = 'ticket_only' | 'initials' | 'first_name_initial' | 'full_name';
export type TvTheme = 'light' | 'dark';

export interface ApiTvDisplay {
    id: string;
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
    activeDevicesCount: number;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface SaveTvDisplayPayload {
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

export interface ApiTvDisplayDevice {
    id: string;
    tvDisplayId: string;
    label: string | null;
    ipAddress: string | null;
    userAgent: string | null;
    lastSeenAt: string | null;
    revokedAt: string | null;
    pairedById: string | null;
    pairedByName: string | null;
    createdAt: string;
}

export type QueueTicketPriority = 'normal' | 'priority' | 'urgent';
export type QueueTicketStatus =
    'waiting' | 'called' | 'in_service' | 'completed' | 'no_show' | 'cancelled';

export interface ApiQueueTicket {
    id: string;
    clinicDate: string;
    prefix: string;
    sequenceNumber: number;
    ticketCode: string;
    priority: QueueTicketPriority;
    status: QueueTicketStatus;
    appointmentId: string | null;
    patientId: string | null;
    patientNameSnapshot: string | null;
    professionalId: string | null;
    professionalNameSnapshot: string | null;
    departmentId: string | null;
    departmentNameSnapshot: string | null;
    locationId: string | null;
    locationNameSnapshot: string | null;
    callCount: number;
    calledAt: string | null;
    lastCalledAt: string | null;
    inServiceAt: string | null;
    finishedAt: string | null;
    lastCalledById: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface QueueTicketsResponse {
    clinicDate: string;
    tickets: ApiQueueTicket[];
}

export interface IssueQueueTicketPayload {
    patientName?: string | null;
    priority: QueueTicketPriority;
    appointmentId?: string | null;
    patientId?: string | null;
    departmentId?: string | null;
    professionalId?: string | null;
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

export type TvPairingStatus = 'pending' | 'approved' | 'expired';

export interface TvPairingStatusResult {
    status: TvPairingStatus;
}
