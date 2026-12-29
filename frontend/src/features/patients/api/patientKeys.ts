import type {
    ListClinicalEvolutionGrantsParams,
    ListPatientAccessGrantsParams,
    PatientClinicalEvolutionsFilterParams,
    PatientDocumentsFilterParams,
    PatientFilesFilterParams,
    PatientsListParams,
    PatientTimelineFilterParams,
} from '../types';
export const patientKeys = {
    all: ['patients'] as const,
    access: () => [...patientKeys.all, 'access'] as const,
    accessGrantsAll: () => [...patientKeys.all, 'access-grants'] as const,
    accessGrants: (params: ListPatientAccessGrantsParams) =>
        [...patientKeys.accessGrantsAll(), params] as const,
    lists: () => [...patientKeys.all, 'list'] as const,
    list: (params: PatientsListParams) => [...patientKeys.lists(), params] as const,
    detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
    timelinesAll: () => [...patientKeys.all, 'timeline'] as const,
    timelines: (id: string) => [...patientKeys.timelinesAll(), id] as const,
    timeline: (id: string, params: PatientTimelineFilterParams) =>
        [...patientKeys.timelines(id), params] as const,
    clinicalProfile: (id: string) => [...patientKeys.all, 'clinical-profile', id] as const,
    evolutionDepartments: () => [...patientKeys.all, 'evolution-departments'] as const,
    evolutionAiLimit: () => [...patientKeys.all, 'evolution-ai-limit'] as const,
    evolutionGrantsAll: () => [...patientKeys.all, 'evolution-grants'] as const,
    evolutionGrants: (params: ListClinicalEvolutionGrantsParams) =>
        [...patientKeys.evolutionGrantsAll(), params] as const,
    evolutionsAll: () => [...patientKeys.all, 'evolutions'] as const,
    evolutions: (id: string) => [...patientKeys.evolutionsAll(), id] as const,
    evolutionAuthors: (id: string) => [...patientKeys.evolutions(id), 'authors'] as const,
    evolutionLists: (id: string) => [...patientKeys.evolutions(id), 'list'] as const,
    evolutionList: (id: string, params: PatientClinicalEvolutionsFilterParams) =>
        [...patientKeys.evolutionLists(id), params] as const,
    evolutionDetail: (id: string, evolutionId: string) =>
        [...patientKeys.evolutions(id), 'detail', evolutionId] as const,
    evolutionAttendanceStatus: (id: string) =>
        [...patientKeys.evolutions(id), 'attendance-status'] as const,
    documentsAll: () => [...patientKeys.all, 'documents'] as const,
    documents: (id: string) => [...patientKeys.documentsAll(), id] as const,
    documentList: (id: string, params: PatientDocumentsFilterParams) =>
        [...patientKeys.documents(id), 'list', params] as const,
    prescriptionMedicationsAll: () => [...patientKeys.all, 'prescription-medications'] as const,
    prescriptionMedicationsList: (params: {
        page?: number;
        limit?: number;
        search?: string;
    }) => [...patientKeys.prescriptionMedicationsAll(), 'list', params] as const,
    filesAll: () => [...patientKeys.all, 'files'] as const,
    files: (id: string) => [...patientKeys.filesAll(), id] as const,
    fileList: (id: string, params: PatientFilesFilterParams) =>
        [...patientKeys.files(id), 'list', params] as const,
    odontograms: (id: string) => [...patientKeys.all, 'odontograms', id] as const,
    anthropometry: (id: string) => [...patientKeys.all, 'anthropometry', id] as const,
    tomographiesAll: () => [...patientKeys.all, 'tomographies'] as const,
    tomographies: (id: string) => [...patientKeys.tomographiesAll(), id] as const,
    tomographyList: (id: string, params: { page: number; limit: number }) =>
        [...patientKeys.tomographies(id), 'list', params] as const,
    tomographyDetail: (id: string, tomographyId: string) =>
        [...patientKeys.tomographies(id), 'detail', tomographyId] as const,
    tomographyImports: (id: string, activeOnly: boolean) =>
        [...patientKeys.tomographies(id), 'imports', activeOnly] as const,
    documentSignature: (
        patientId: string,
        targetType: 'patient_document' | 'clinical_evolution' | 'budget_contract',
        targetId: string,
    ) => [...patientKeys.all, 'document-signature', patientId, targetType, targetId] as const,
    budgetList: (patientId: string) => [...patientKeys.all, 'budgets', patientId, 'list'] as const,
    budgetDetail: (patientId: string, budgetId: string) =>
        [...patientKeys.all, 'budgets', patientId, 'detail', budgetId] as const,
    budgetContractTemplatesAll: () =>
        [...patientKeys.all, 'budget-contract-templates'] as const,
    budgetContractTemplatesList: (params: {
        page?: number;
        limit?: number;
        search?: string;
    }) => [...patientKeys.budgetContractTemplatesAll(), 'list', params] as const,
    budgetContractTemplate: (templateId: string) =>
        [...patientKeys.budgetContractTemplatesAll(), 'detail', templateId] as const,
};
