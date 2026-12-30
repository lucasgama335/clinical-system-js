import { AppError } from '@/common/exceptions/AppError';
import type { DocumentSignatureSummaryDTO } from '@/modules/document-signatures/document-signatures.types';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import type { BudgetDentalFollowupItemInput } from './patient-budgets.dental-followup-gateway';
import { buildBudgetSnapshotBlock, calculateAgeFromIsoDate, isDentalServiceType } from './patient-budgets.domain';
import {
    DENTAL_REGION_LABELS,
    type BudgetContractEditableInput,
    type BudgetContractSnapshotJson,
    type DentalRegionCode,
    type PatientBudgetContractRow,
    type PatientBudgetContractView,
    type PatientBudgetItemView,
    type PatientBudgetListRecord,
} from './patient-budgets.types';

export function formatBudgetUserName(user: { firstName: string; lastName: string }): string {
    return `${user.firstName} ${user.lastName}`.trim();
}

export function mapBudgetItemView(item: PatientBudgetListRecord['items'][number]): PatientBudgetItemView {
    return {
        id: item.id,
        sortOrder: item.sortOrder,
        serviceId: item.serviceId,
        serviceName: item.serviceName,
        category: item.category,
        serviceType: item.serviceType,
        professionalId: item.professionalId,
        professionalName: item.professionalName,
        singleValueForRegions: item.singleValueForRegions,
        totalPriceCents: item.totalPriceCents,
        regions: item.regions ?? [],
    };
}

export function mapBudgetContractView(
    contract: PatientBudgetContractRow,
    signature: DocumentSignatureSummaryDTO | null,
): PatientBudgetContractView {
    return {
        id: contract.id,
        budgetId: contract.budgetId,
        patientId: contract.patientId,
        title: contract.title,
        content: contract.content,
        snapshot: contract.snapshot,
        allowPatientSignature: contract.allowPatientSignature,
        allowProfessionalSignature: contract.allowProfessionalSignature,
        pdfUploadId: contract.pdfUploadId,
        pdfUrl: contract.pdfUploadId ? buildUploadContentUrl(contract.pdfUploadId) : null,
        generatedAt: contract.generatedAt,
        createdAt: contract.createdAt,
        updatedAt: contract.updatedAt,
        signature,
    };
}

export function buildDentalFollowupItemsFromRecord(record: PatientBudgetListRecord): BudgetDentalFollowupItemInput[] {
    const fallbackProfessionalId = record.budget.responsibleProfessionalId;
    return record.items
        .filter((item) => isDentalServiceType(item.serviceType))
        .map((item) => {
            if (!item.serviceId) {
                throw new AppError(
                    `O serviço odontológico "${item.serviceName}" não possui vínculo com o catálogo de serviços.`,
                    400,
                    'BUDGET_DENTAL_SERVICE_UNAVAILABLE',
                );
            }
            const professionalId = item.professionalId ?? fallbackProfessionalId;
            if (!professionalId) {
                throw new AppError(
                    `O serviço "${item.serviceName}" não possui profissional realizante válido para o FollowUp Odontológico.`,
                    400,
                    'BUDGET_DENTAL_PROFESSIONAL_UNAVAILABLE',
                );
            }
            const toothCodes = item.regions.filter((region) => region.kind === 'tooth').map((region) => region.code);
            const regions = item.regions
                .filter((region) => region.kind === 'region')
                .map((region) => DENTAL_REGION_LABELS[region.code as DentalRegionCode] ?? region.code);
            return {
                budgetItemId: item.id,
                serviceId: item.serviceId,
                serviceName: item.serviceName,
                professionalId,
                professionalName: item.professionalName,
                toothCodes,
                regions,
            };
        });
}

export function buildBudgetContractSnapshot(
    editable: BudgetContractEditableInput,
    budget: PatientBudgetListRecord['budget'],
    items: PatientBudgetListRecord['items'],
    generatedAt: Date,
): BudgetContractSnapshotJson {
    const birthDate = editable.patient.birthDate.trim();
    const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? calculateAgeFromIsoDate(birthDate, generatedAt) : null;
    return {
        patient: {
            name: editable.patient.name.trim(),
            cpf: editable.patient.cpf.trim(),
            rg: editable.patient.rg.trim(),
            birthDate,
            age,
            email: editable.patient.email.trim(),
            phone: editable.patient.phone.trim(),
            address: editable.patient.address.trim(),
        },
        guardian: {
            name: editable.guardian.name.trim(),
            cpf: editable.guardian.cpf.trim(),
            phone: editable.guardian.phone.trim(),
        },
        professional: {
            name: editable.professional.name.trim(),
            cpf: editable.professional.cpf.trim(),
            councilRegistration: editable.professional.councilRegistration.trim(),
        },
        clinic: {
            name: editable.clinic.name.trim(),
            cnpj: editable.clinic.cnpj.trim(),
            phone: editable.clinic.phone.trim(),
            address: editable.clinic.address.trim(),
        },
        budget: buildBudgetSnapshotBlock(budget, items, generatedAt),
    };
}
