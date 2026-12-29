import type { ApiDocumentSignature } from './documents';
import type {
    ClinicalServiceCategory,
    ClinicalServiceType,
    FinancialOrderStatus,
} from '@/features/financial/types';

export type PatientBudgetStatus = 'pending' | 'approved' | 'rejected';

export type DentalRegionKind = 'tooth' | 'region';
export type DentalRegionCode = 'maxilla' | 'mandible' | 'face' | 'upper_arch' | 'lower_arch' | 'arches';

export interface BudgetDentalRegion {
    kind: DentalRegionKind;
    code: string;
    priceCents: number | null;
}

export interface BudgetRichTextMark {
    type: 'bold' | 'italic' | 'underline';
}

export interface BudgetRichTextNode {
    type: string;
    attrs?: Record<string, unknown>;
    content?: BudgetRichTextNode[];
    text?: string;
    marks?: BudgetRichTextMark[];
}

export interface BudgetRichTextDocument {
    type: 'doc';
    content: BudgetRichTextNode[];
}

export interface ApiBudgetFinancialOrder {
    id: string;
    status: FinancialOrderStatus;
    grossTotalCents: number;
    totalPaidCents: number;
}

export interface ApiBudgetCapabilities {
    canView: boolean;
    canManage: boolean;
}

export interface ApiPatientBudgetItem {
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
    regions: BudgetDentalRegion[];
}

export interface BudgetContractSnapshot {
    patient: {
        name: string;
        cpf: string;
        rg: string;
        birthDate: string;
        age: number | null;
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
    budget: {
        number: number;
        description: string;
        issueDate: string;
        dueDate: string | null;
        subtotalCents: number;
        discountCents: number;
        totalCents: number;
        treatments: {
            serviceName: string;
            professionalName: string;
            regionsLabel: string;
            totalPriceCents: number;
        }[];
        generatedAt: string;
    };
}

export interface BudgetContractEditableSnapshot {
    patient: Omit<BudgetContractSnapshot['patient'], 'age'>;
    guardian: BudgetContractSnapshot['guardian'];
    professional: BudgetContractSnapshot['professional'];
    clinic: BudgetContractSnapshot['clinic'];
}

export interface ApiBudgetContract {
    id: string;
    budgetId: string;
    patientId: string;
    title: string;
    content: BudgetRichTextDocument;
    snapshot: BudgetContractSnapshot;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    pdfUploadId: string | null;
    pdfUrl: string | null;
    generatedAt: string;
    createdAt: string;
    updatedAt: string;
    signature: ApiDocumentSignature | null;
}

export interface ApiPatientBudgetSummary {
    id: string;
    patientId: string;
    number: number;
    description: string;
    issueDate: string;
    dueDate: string | null;
    notes: string | null;
    status: PatientBudgetStatus;
    responsibleProfessional: {
        id: string | null;
        name: string;
        councilRegistration?: string | null;
    };
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    itemsCount: number;
    rejectionReason: string | null;
    rejectedAt: string | null;
    rejectedBy: { id: string | null; name: string | null } | null;
    approvedAt: string | null;
    approvedBy: { id: string | null; name: string | null } | null;
    sourceBudgetId: string | null;
    createdById: string | null;
    createdByName: string | null;
    createdAt: string;
    updatedAt: string;
    financialOrder: ApiBudgetFinancialOrder | null;
    capabilities: ApiBudgetCapabilities;
    odontogramId: string | null;
    hasDentalItems: boolean;
    dentalFollowupCount: number;
    contract: {
        id: string;
        generatedAt: string;
        signature: ApiDocumentSignature | null;
    } | null;
}

export interface ApiPatientBudgetDetail extends Omit<ApiPatientBudgetSummary, 'contract'> {
    items: ApiPatientBudgetItem[];
    contract: ApiBudgetContract | null;
}

export interface SaveBudgetItemPayload {
    serviceId: string;
    professionalId: string;
    singleValueForRegions: boolean;
    totalPriceCents: number | null;
    regions: { kind: DentalRegionKind; code: string; priceCents: number | null }[];
}

export interface SavePatientBudgetPayload {
    description: string;
    issueDate: string;
    dueDate: string | null;
    notes: string | null;
    responsibleProfessionalId: string;
    discountCents: number;
    items: SaveBudgetItemPayload[];
    expectedUpdatedAt?: string;
}

export interface SaveBudgetContractPayload {
    title: string;
    content: BudgetRichTextDocument;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    snapshot: BudgetContractEditableSnapshot;
    expectedUpdatedAt?: string;
}

export interface BudgetContractTemplateSummary {
    id: string;
    name: string;
    title: string;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    isDefault: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface BudgetContractTemplate extends BudgetContractTemplateSummary {
    content: BudgetRichTextDocument;
}

export interface BudgetContractTemplatesListQueryParams {
    page?: number;
    limit?: number;
    search?: string;
}

export interface SaveBudgetContractTemplatePayload {
    name: string;
    title: string;
    content: BudgetRichTextDocument;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    isDefault: boolean;
}

export interface UpdateBudgetContractTemplatePayload
    extends Partial<SaveBudgetContractTemplatePayload> {
    expectedUpdatedAt?: string;
}
