import {
    patientAlcoholUse,
    patientBloodType,
    PatientClinicalAllergyJson,
    PatientClinicalConditionJson,
    PatientClinicalMedicationJson,
    patientClinicalProfiles,
    PatientClinicalSurgeryJson,
    patientPhysicalActivity,
    patientSmokingStatus,
} from '@/database/schema';

export type PatientBloodType = (typeof patientBloodType.enumValues)[number];
export type PatientSmokingStatus = (typeof patientSmokingStatus.enumValues)[number];
export type PatientAlcoholUse = (typeof patientAlcoholUse.enumValues)[number];
export type PatientPhysicalActivity = (typeof patientPhysicalActivity.enumValues)[number];

export type ClinicalAllergyItem = PatientClinicalAllergyJson;
export type ClinicalConditionItem = PatientClinicalConditionJson;
export type ClinicalMedicationItem = PatientClinicalMedicationJson;
export type ClinicalSurgeryItem = PatientClinicalSurgeryJson;

export type PatientClinicalProfileRecord = typeof patientClinicalProfiles.$inferSelect;

export interface PatientClinicalProfileView {
    id: string | null;
    patientId: string;
    exists: boolean;
    bloodType: PatientBloodType | null;
    hasKnownAllergies: boolean | null;
    allergies: ClinicalAllergyItem[];
    clinicalAlerts: string | null;
    chronicConditions: ClinicalConditionItem[];
    continuousMedications: ClinicalMedicationItem[];
    pastSurgeries: ClinicalSurgeryItem[];
    familyHistory: string | null;
    smokingStatus: PatientSmokingStatus | null;
    alcoholUse: PatientAlcoholUse | null;
    physicalActivity: PatientPhysicalActivity | null;
    generalClinicalNotes: string | null;
    updatedById: string | null;
    updatedByName: string | null;
    createdAt: Date | null;
    updatedAt: Date | null;
}

export type UpsertPatientClinicalProfilePersistenceInput = Omit<PatientClinicalProfileRecord, 'id' | 'createdAt' | 'updatedAt'>;
