import type { DentalFollowupHistoryAction, DentalFollowupHistoryMetadata, DentalFollowupStage } from '@/database/schema';

export interface DentalLabelView {
    id: string;
    name: string;
    color: string;
    usageCount?: number;
}

export interface DentalLaboratoryView {
    id: string;
    name: string;
    whatsappPhone: string;
    usageCount?: number;
}

export interface DentalFollowupSummary {
    id: string;
    patientId: string | null;
    patientName: string;
    professionalId: string | null;
    professionalName: string;
    serviceId: string | null;
    serviceName: string;
    description: string;
    stage: DentalFollowupStage;
    label: DentalLabelView | null;
    toothCodes: string[];
    regions: string[];
    color: string | null;
    laboratory: DentalLaboratoryView | null;
    sentDate: string | null;
    deliveryDueDate: string | null;
    isOverdue: boolean;
    hasAppointment: boolean;
    hasFinancialOrder: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface DentalFollowupNoteView {
    id: string;
    authorId: string | null;
    authorName: string;
    content: string;
    createdAt: string;
}

export interface DentalFollowupHistoryView {
    id: string;
    actorId: string | null;
    actorName: string;
    action: DentalFollowupHistoryAction;
    fromStage: DentalFollowupStage | null;
    toStage: DentalFollowupStage | null;
    metadata: DentalFollowupHistoryMetadata;
    createdAt: string;
}

export interface DentalFollowupAppointmentSummary {
    id: string;
    startsAt: string;
    endsAt: string;
    status: string;
    type: string;
    professionalName: string;
}

export interface DentalFollowupFinancialOrderSummary {
    id: string;
    status: string;
    totalCents: number;
    totalPaidCents: number;
}

export interface DentalFollowupDetail extends DentalFollowupSummary {
    labInstructions: string | null;
    appointment: DentalFollowupAppointmentSummary | null;
    financialOrder: DentalFollowupFinancialOrderSummary | null;
    notes: DentalFollowupNoteView[];
    history: DentalFollowupHistoryView[];
}

export interface DentalFollowupServiceOption {
    id: string;
    name: string;
    category: string;
    cashPriceCents: number;
    installmentPriceCents: number;
    defaultMaterialCostCents: number;
}

export interface DentalFollowupProfessionalsOption {
    id: string;
    name: string;
}

export interface DentalFollowupOptions {
    professionals: DentalFollowupProfessionalsOption[];
    services: DentalFollowupServiceOption[];
    laboratories: DentalLaboratoryView[];
    labels: DentalLabelView[];
}

export interface DentalFollowupProfessionalSummary {
    total: number;
    inProgress: number;
    completed: number;
    countsByStage: Record<DentalFollowupStage, number>;
}

export interface DentalFollowupBoardFilters {
    patient?: string;
    treatment?: string;
    laboratory?: string;
    overdue?: boolean;
}

export interface UnapprovedDentalBudgetItemView {
    id: string;
    serviceId: string | null;
    serviceName: string;
    professionalName: string;
    toothCodes: string[];
    regions: string[];
}

export interface UnapprovedDentalBudgetView {
    id: string;
    patientId: string;
    patientName: string;
    number: number;
    description: string;
    issueDate: string;
    dueDate: string | null;
    responsibleProfessionalName: string;
    totalCents: number;
    discountCents: number;
    itemsCount: number;
    dentalItemsCount: number;
    dentalItems: UnapprovedDentalBudgetItemView[];
    capabilities: {
        canView: boolean;
        canManage: boolean;
    };
    canApprove: boolean;
}

export interface UnapprovedDentalBudgetsListResult {
    budgets: UnapprovedDentalBudgetView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface CreateDentalFollowupInput {
    patientId: string;
    professionalId: string;
    serviceId: string;
    description: string;
}

export interface UpdateDentalFollowupInput {
    patientId?: string;
    professionalId?: string;
    serviceId?: string;
    description?: string;
    labelId?: string | null;
    toothCodes?: string[];
    regions?: string[];
    color?: string | null;
    laboratoryId?: string | null;
    labInstructions?: string | null;
    sentDate?: string | null;
    deliveryDueDate?: string | null;
    expectedUpdatedAt?: string;
}

export interface UpdateDentalFollowupStageInput {
    stage: DentalFollowupStage;
    sentDate?: string | null;
    deliveryDueDate?: string | null;
    expectedUpdatedAt?: string;
}

export interface UpdateDentalFollowupLinksInput {
    appointmentId?: string | null;
    financialOrderId?: string | null;
}

export interface CreateDentalFollowupNoteInput {
    content: string;
}

export interface CreateDentalLabelInput {
    name: string;
    color: string;
}

export interface UpdateDentalLabelInput {
    name?: string;
    color?: string;
}

export interface CreateDentalLaboratoryInput {
    name: string;
    whatsappPhone: string;
}

export interface UpdateDentalLaboratoryInput {
    name?: string;
    whatsappPhone?: string;
}

/** Linha combinada do quadro/detalhe (com nomes atuais via join e fallback de snapshot). */
export interface DentalFollowupJoinedRow {
    id: string;
    patientId: string | null;
    patientName: string;
    professionalId: string | null;
    professionalName: string;
    serviceId: string | null;
    serviceName: string;
    description: string;
    stage: DentalFollowupStage;
    labelId: string | null;
    labelName: string | null;
    labelColor: string | null;
    toothCodes: string[];
    regions: string[];
    color: string | null;
    laboratoryId: string | null;
    laboratoryName: string | null;
    laboratoryWhatsappPhone: string | null;
    labInstructions: string | null;
    sentDate: string | null;
    deliveryDueDate: string | null;
    isOverdue: boolean;
    appointmentId: string | null;
    financialOrderId: string | null;
    createdAt: Date;
    updatedAt: Date;
}

/** Referência mínima usada para validar/vincular agendamentos. */
export interface DentalFollowupAppointmentReference {
    id: string;
    patientId: string | null;
    startsAt: Date;
    endsAt: Date;
    status: string;
    type: string;
    professionalName: string;
}
