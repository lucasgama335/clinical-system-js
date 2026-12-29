import type {
    dentalFollowupAppointmentSchema,
    dentalFollowupHistorySchema,
    dentalFollowupNoteSchema,
    dentalFollowupOptionsSchema,
    dentalFollowupProfessionalSummarySchema,
    dentalFollowupSummarySchema,
    dentalFollowupDetailSchema,
    dentalFollowupStageSchema,
    dentalLabelSchema,
    dentalLaboratorySchema,
    unapprovedDentalBudgetItemSchema,
    unapprovedDentalBudgetSchema,
} from './schemas/dentalFollowupsSchemas';
import type { z } from 'zod';

export type DentalFollowupStage = z.infer<typeof dentalFollowupStageSchema>;
export type DentalLabel = z.infer<typeof dentalLabelSchema>;
export type DentalLaboratory = z.infer<typeof dentalLaboratorySchema>;
export type DentalFollowupSummary = z.infer<typeof dentalFollowupSummarySchema>;
export type DentalFollowupDetail = z.infer<typeof dentalFollowupDetailSchema>;
export type DentalFollowupNote = z.infer<typeof dentalFollowupNoteSchema>;
export type DentalFollowupHistory = z.infer<typeof dentalFollowupHistorySchema>;
export type DentalFollowupAppointment = z.infer<typeof dentalFollowupAppointmentSchema>;
export type DentalFollowupOptions = z.infer<typeof dentalFollowupOptionsSchema>;
export type DentalFollowupProfessionalSummary = z.infer<
    typeof dentalFollowupProfessionalSummarySchema
>;
export type DentalFollowupServiceOption = DentalFollowupOptions['services'][number];
export type UnapprovedDentalBudgetItem = z.infer<typeof unapprovedDentalBudgetItemSchema>;
export type UnapprovedDentalBudget = z.infer<typeof unapprovedDentalBudgetSchema>;

export interface DentalFollowupBoardFilters {
    patient?: string;
    treatment?: string;
    laboratory?: string;
    overdue?: boolean;
}

export interface UnapprovedDentalBudgetsQueryParams {
    page?: number;
    limit?: number;
    patient?: string;
    treatment?: string;
}

export interface CreateDentalFollowupPayload {
    patientId: string;
    professionalId: string;
    serviceId: string;
    description: string;
}

export interface UpdateDentalFollowupPayload {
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

export interface UpdateDentalFollowupStagePayload {
    stage: DentalFollowupStage;
    sentDate?: string | null;
    deliveryDueDate?: string | null;
    expectedUpdatedAt?: string;
}

export interface UpdateDentalFollowupLinksPayload {
    appointmentId?: string | null;
    financialOrderId?: string | null;
}

export interface CreateDentalLabelPayload {
    name: string;
    color: string;
}

export interface UpdateDentalLabelPayload {
    name?: string;
    color?: string;
}

export interface CreateDentalLaboratoryPayload {
    name: string;
    whatsappPhone: string;
}

export interface UpdateDentalLaboratoryPayload {
    name?: string;
    whatsappPhone?: string;
}
