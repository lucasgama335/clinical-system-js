import type {
    BudgetContractSnapshotJson,
    BudgetDentalRegionJson,
    BudgetRichTextDocumentJson,
    patientBudgetContracts,
    patientBudgetItems,
    patientBudgets,
    patientBudgetStatus,
} from '@/database/schema';
import type { ClinicalServiceCategory, ClinicalServiceType, FinancialOrderStatus } from '@/database/schema';
import type { DocumentSignatureSummaryDTO } from '@/modules/document-signatures/document-signatures.types';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';

export type PatientBudgetStatus = (typeof patientBudgetStatus.enumValues)[number];
export type PatientBudgetRow = typeof patientBudgets.$inferSelect;
export type PatientBudgetItemRow = typeof patientBudgetItems.$inferSelect;
export type PatientBudgetContractRow = typeof patientBudgetContracts.$inferSelect;

export type { BudgetContractSnapshotJson, BudgetDentalRegionJson, BudgetRichTextDocumentJson };

export type DentalRegionCode = 'maxilla' | 'mandible' | 'face' | 'upper_arch' | 'lower_arch' | 'arches';

export const DENTAL_REGION_LABELS: Record<DentalRegionCode, string> = {
    maxilla: 'Maxila',
    mandible: 'Mandíbula',
    face: 'Face',
    upper_arch: 'Arcada superior',
    lower_arch: 'Arcada inferior',
    arches: 'Arcadas',
};

export const BUDGET_STATUS_LABELS: Record<PatientBudgetStatus, string> = {
    pending: 'Em aberto',
    approved: 'Aprovado',
    rejected: 'Reprovado',
};

export interface BudgetAccessSubject {
    createdById: string | null;
    responsibleProfessionalId: string | null;
    realizanteProfessionalIds: readonly string[];
}

export interface BudgetCapabilities {
    canView: boolean;
    canManage: boolean;
}

export interface BudgetFinancialOrderSummary {
    id: string;
    status: FinancialOrderStatus;
    grossTotalCents: number;
    totalPaidCents: number;
}

export interface PatientBudgetListRecord {
    budget: PatientBudgetRow;
    items: PatientBudgetItemRow[];
    financialOrder: BudgetFinancialOrderSummary | null;
    contract: { id: string; generatedAt: Date } | null;
    dentalFollowupCount: number;
}

export interface PatientBudgetDetailRecord extends PatientBudgetListRecord {
    contractRow: PatientBudgetContractRow | null;
}

export interface PatientBudgetItemView {
    id: string;
    sortOrder: number;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    serviceType: ClinicalServiceType | null;
    professionalId: string | null;
    professionalName: string;
    singleValueForRegions: boolean;
    totalPriceCents: number;
    regions: BudgetDentalRegionJson[];
}

export interface PatientBudgetContractView {
    id: string;
    budgetId: string;
    patientId: string;
    title: string;
    content: BudgetRichTextDocumentJson;
    snapshot: BudgetContractSnapshotJson;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    pdfUploadId: string | null;
    pdfUrl: string | null;
    generatedAt: Date;
    createdAt: Date;
    updatedAt: Date;
    signature: DocumentSignatureSummaryDTO | null;
}

export interface PatientBudgetSummaryView {
    id: string;
    patientId: string;
    number: number;
    description: string;
    issueDate: string;
    dueDate: string | null;
    notes: string | null;
    status: PatientBudgetStatus;
    responsibleProfessional: { id: string | null; name: string; councilRegistration: string | null };
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    itemsCount: number;
    rejectionReason: string | null;
    rejectedAt: Date | null;
    rejectedBy: { id: string | null; name: string | null } | null;
    approvedAt: Date | null;
    approvedBy: { id: string | null; name: string | null } | null;
    sourceBudgetId: string | null;
    createdById: string | null;
    createdByName: string | null;
    createdAt: Date;
    updatedAt: Date;
    financialOrder: BudgetFinancialOrderSummary | null;
    capabilities: BudgetCapabilities;
    odontogramId: string | null;
    hasDentalItems: boolean;
    dentalFollowupCount: number;
    contract: {
        id: string;
        generatedAt: Date;
        signature: DocumentSignatureSummaryDTO | null;
    } | null;
}

export interface PatientBudgetDetailView extends Omit<PatientBudgetSummaryView, 'contract'> {
    items: PatientBudgetItemView[];
    contract: PatientBudgetContractView | null;
}

export interface PatientBudgetsListResponse {
    budgets: PatientBudgetSummaryView[];
}

export interface PatientBudgetResponse {
    budget: PatientBudgetDetailView;
}

export interface PatientBudgetContractResponse {
    contract: PatientBudgetContractView;
}

export interface BudgetItemRegionInput {
    kind: 'tooth' | 'region';
    code: string;
    priceCents?: number | null;
}

export interface BudgetItemInput {
    serviceId: string;
    professionalId: string;
    singleValueForRegions?: boolean;
    totalPriceCents?: number | null;
    regions?: BudgetItemRegionInput[];
}

export interface PatientBudgetWritableInput {
    description: string;
    issueDate: string;
    dueDate?: string | null;
    notes?: string | null;
    responsibleProfessionalId: string;
    discountCents: number;
    items: readonly BudgetItemInput[];
}

export interface ResolvedBudgetItem {
    serviceId: string;
    serviceName: string;
    category: ClinicalServiceCategory;
    serviceType: ClinicalServiceType | null;
    professionalId: string;
    professionalName: string;
    singleValueForRegions: boolean;
    totalPriceCents: number;
    regions: BudgetDentalRegionJson[];
    sortOrder: number;
}

export interface CalculatedBudgetTotals {
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
}

export interface BudgetContractEditableInput {
    patient: {
        name: string;
        cpf: string;
        rg: string;
        birthDate: string;
        email: string;
        phone: string;
        address: string;
    };
    guardian: {
        name: string;
        cpf: string;
        phone: string;
    };
    professional: {
        name: string;
        cpf: string;
        councilRegistration: string;
    };
    clinic: {
        name: string;
        cnpj: string;
        phone: string;
        address: string;
    };
}

export interface SaveBudgetContractInput {
    title: string;
    content: BudgetRichTextDocumentJson;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    snapshot: BudgetContractEditableInput;
    expectedUpdatedAt?: string;
}

export interface BudgetSignatureAccessContext {
    contractId: string;
    budgetId: string;
    patientId: string;
    budget: BudgetAccessSubject;
    contract: PatientBudgetContractRow;
}

export interface BudgetContractUpsertPersistenceInput {
    budgetId: string;
    patientId: string;
    title: string;
    content: BudgetRichTextDocumentJson;
    snapshot: BudgetContractSnapshotJson;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    pdfUploadId: string;
    generatedById: string;
}

export type BudgetContractUploadRef = UploadStorageRef;
