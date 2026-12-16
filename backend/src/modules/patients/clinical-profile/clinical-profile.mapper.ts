import { isDeepStrictEqual } from 'node:util';
import {
    PatientClinicalProfileRecord,
    PatientClinicalProfileView,
    UpsertPatientClinicalProfilePersistenceInput,
} from './patient-clinical-profile.types';

export const CLINICAL_PROFILE_FIELDS = [
    'bloodType',
    'hasKnownAllergies',
    'allergies',
    'clinicalAlerts',
    'chronicConditions',
    'continuousMedications',
    'pastSurgeries',
    'familyHistory',
    'smokingStatus',
    'alcoholUse',
    'physicalActivity',
    'generalClinicalNotes',
] as const;

export type ClinicalProfileComparableField = (typeof CLINICAL_PROFILE_FIELDS)[number];

const CLINICAL_FIELD_LABELS: Record<ClinicalProfileComparableField, string> = {
    bloodType: 'Tipo sanguíneo',
    hasKnownAllergies: 'Status de alergias',
    allergies: 'Alergias',
    clinicalAlerts: 'Alertas clínicos',
    chronicConditions: 'Condições crônicas',
    continuousMedications: 'Medicamentos contínuos',
    pastSurgeries: 'Cirurgias e internações',
    familyHistory: 'Histórico familiar',
    smokingStatus: 'Tabagismo',
    alcoholUse: 'Etilismo',
    physicalActivity: 'Atividade física',
    generalClinicalNotes: 'Observações clínicas gerais',
};

export function buildEmptyProfileView(patientId: string): PatientClinicalProfileView {
    return {
        id: null,
        patientId,
        exists: false,
        bloodType: null,
        hasKnownAllergies: null,
        allergies: [],
        clinicalAlerts: null,
        chronicConditions: [],
        continuousMedications: [],
        pastSurgeries: [],
        familyHistory: null,
        smokingStatus: null,
        alcoholUse: null,
        physicalActivity: null,
        generalClinicalNotes: null,
        updatedById: null,
        updatedByName: null,
        createdAt: null,
        updatedAt: null,
    };
}

export function toProfileView(record: PatientClinicalProfileRecord, updatedByName: string | null): PatientClinicalProfileView {
    return {
        id: record.id,
        patientId: record.patientId,
        exists: true,
        bloodType: record.bloodType,
        hasKnownAllergies: record.hasKnownAllergies,
        allergies: record.allergies,
        clinicalAlerts: record.clinicalAlerts,
        chronicConditions: record.chronicConditions,
        continuousMedications: record.continuousMedications,
        pastSurgeries: record.pastSurgeries,
        familyHistory: record.familyHistory,
        smokingStatus: record.smokingStatus,
        alcoholUse: record.alcoholUse,
        physicalActivity: record.physicalActivity,
        generalClinicalNotes: record.generalClinicalNotes,
        updatedById: record.updatedById,
        updatedByName: updatedByName ?? record.updatedByName ?? null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

export function computeProfileChangedFields(
    existing: PatientClinicalProfileRecord | null,
    next: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId' | 'updatedById' | 'updatedByName'>,
): ClinicalProfileComparableField[] {
    const baseline = existing ?? buildEmptyProfileView('');
    // `isDeepStrictEqual` ignora a reordenação interna de chaves do `jsonb` no PostgreSQL
    return CLINICAL_PROFILE_FIELDS.filter((field) => !isDeepStrictEqual(baseline[field], next[field]));
}

export function buildClinicalTimelineSummary(changedFields: readonly ClinicalProfileComparableField[], isInitialCreation: boolean): string {
    const uniqueLabels: string[] = [];
    for (const field of changedFields) {
        const label = field === 'hasKnownAllergies' && changedFields.includes('allergies') ? CLINICAL_FIELD_LABELS.allergies : CLINICAL_FIELD_LABELS[field];
        if (!uniqueLabels.includes(label)) {
            uniqueLabels.push(label);
        }
    }

    const prefix = isInitialCreation ? 'Seções preenchidas' : 'Seções atualizadas';
    if (uniqueLabels.length <= 4) {
        return `${prefix}: ${uniqueLabels.join(', ')}.`;
    }

    const remaining = uniqueLabels.length - 4;
    return `${prefix}: ${uniqueLabels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'seção' : 'seções'}.`;
}
