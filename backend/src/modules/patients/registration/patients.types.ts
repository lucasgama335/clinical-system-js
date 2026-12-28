import { patientBiologicalSex, patientCoverageType, patientGenderIdentity, patientMaritalStatus, patients } from '@/database/schema';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';

export type PatientBiologicalSex = (typeof patientBiologicalSex.enumValues)[number];
export type PatientGenderIdentity = (typeof patientGenderIdentity.enumValues)[number];
export type PatientMaritalStatus = (typeof patientMaritalStatus.enumValues)[number];
export type PatientCoverageType = (typeof patientCoverageType.enumValues)[number];

type PatientRow = typeof patients.$inferSelect;
type PatientActivityColumn = 'lastActivityAt' | 'lastActivityType' | 'lastCompletedAppointmentAt' | 'lastDepartmentId' | 'lastProfessionalId';
// Colunas de WhatsApp opcionais no tipo (mesmo padrão das colunas de atividade): o banco sempre as retorna,
// mas fixtures e testes antigos não precisam preenchê-las.
type PatientWhatsappColumn =
    | 'whatsappOptIn'
    | 'whatsappOptInAt'
    | 'whatsappOptInById'
    | 'whatsappOptInSource'
    | 'whatsappConsentVersion'
    | 'whatsappOptOutAt'
    | 'whatsappWid'
    | 'whatsappWidCheckedAt'
    | 'whatsappInvalidNumberAt'
    | 'whatsappLastRecallAt'
    | 'whatsappLastRecommendationAt'
    | 'whatsappLastReviewRequestAt'
    | 'whatsappConsecutiveIgnoredRecalls';
export type Patient = Omit<PatientRow, PatientActivityColumn | PatientWhatsappColumn | 'rg'> &
    Partial<Pick<PatientRow, PatientActivityColumn | PatientWhatsappColumn | 'rg'>>;
export type PatientWithAvatarUrl = Patient & {
    avatarUrl: string | null;
};

export type PatientListItem = Pick<
    Patient,
    | 'id'
    | 'fullName'
    | 'socialName'
    | 'cpf'
    | 'birthDate'
    | 'biologicalSex'
    | 'isIncapable'
    | 'phone'
    | 'email'
    | 'coverageType'
    | 'insuranceName'
    | 'insuranceCardNumber'
    | 'insurancePlan'
    | 'avatarUploadId'
    | 'createdAt'
    | 'updatedAt'
> & {
    avatarUrl?: string | null;
};

export type CreatePatientPersistenceInput = Omit<typeof patients.$inferInsert, 'id' | 'avatarUploadId' | 'createdAt' | 'updatedAt'>;
export type UpdatePatientPersistenceInput = Partial<Omit<typeof patients.$inferInsert, 'id' | 'avatarUploadId' | 'createdById' | 'createdAt' | 'updatedAt'>>;

export interface PatientsFilters {
    search?: string;
    coverageType?: PatientCoverageType;
    startDate?: Date;
    endDate?: Date;
}

export interface PatientsFindManyResponse {
    patients: PatientListItem[];
    total: number;
}

export type PatientListAccessScope = { scope: 'all' } | { scope: 'scoped'; actorId: string };

export interface PaginatedPatientsResponse {
    patients: PatientListItem[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        visibilityScope?: 'all' | 'scoped';
    };
}

export function toPatientWithAvatarUrl<T extends { avatarUploadId: string | null }>(patient: T): T & { avatarUrl: string | null } {
    const avatarUploadId = typeof patient.avatarUploadId === 'string' && patient.avatarUploadId.length > 0 ? patient.avatarUploadId : null;
    return {
        ...patient,
        avatarUrl: avatarUploadId ? buildUploadContentUrl(avatarUploadId) : null,
    };
}
