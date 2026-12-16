export type ApiPatientBloodType =
    | 'A+'
    | 'A-'
    | 'B+'
    | 'B-'
    | 'AB+'
    | 'AB-'
    | 'O+'
    | 'O-'
    | 'unknown';
export type ApiPatientSmokingStatus = 'never' | 'former' | 'current' | 'not_informed';
export type ApiPatientAlcoholUse = 'none' | 'occasional' | 'regular' | 'heavy' | 'not_informed';
export type ApiPatientPhysicalActivity =
    | 'sedentary'
    | 'light'
    | 'moderate'
    | 'active'
    | 'not_informed';
export type ClinicalAllergyCategory =
    | 'medication'
    | 'food'
    | 'environmental'
    | 'latex'
    | 'contrast'
    | 'other';
export type ClinicalAllergySeverity = 'mild' | 'moderate' | 'severe';
export type ClinicalConditionStatus = 'active' | 'controlled' | 'remission';

export interface ApiClinicalAllergyItem {
    substance: string;
    category: ClinicalAllergyCategory;
    reaction: string | null;
    severity: ClinicalAllergySeverity;
}

export interface ApiClinicalConditionItem {
    name: string;
    diagnosedYear: number | null;
    status: ClinicalConditionStatus;
    notes: string | null;
}

export interface ApiClinicalMedicationItem {
    name: string;
    dosage: string | null;
    frequency: string | null;
    notes: string | null;
}

export interface ApiClinicalSurgeryItem {
    procedure: string;
    year: number | null;
    notes: string | null;
}

export interface ApiPatientClinicalProfile {
    id: string | null;
    patientId: string;
    exists: boolean;
    bloodType: ApiPatientBloodType | null;
    hasKnownAllergies: boolean | null;
    allergies: ApiClinicalAllergyItem[];
    clinicalAlerts: string | null;
    chronicConditions: ApiClinicalConditionItem[];
    continuousMedications: ApiClinicalMedicationItem[];
    pastSurgeries: ApiClinicalSurgeryItem[];
    familyHistory: string | null;
    smokingStatus: ApiPatientSmokingStatus | null;
    alcoholUse: ApiPatientAlcoholUse | null;
    physicalActivity: ApiPatientPhysicalActivity | null;
    generalClinicalNotes: string | null;
    updatedById: string | null;
    updatedByName: string | null;
    createdAt: string | null;
    updatedAt: string | null;
}

export interface UpsertPatientClinicalProfilePayload {
    expectedUpdatedAt: string | null;
    bloodType: ApiPatientBloodType | null;
    hasKnownAllergies: boolean | null;
    allergies: ApiClinicalAllergyItem[];
    clinicalAlerts: string | null;
    chronicConditions: ApiClinicalConditionItem[];
    continuousMedications: ApiClinicalMedicationItem[];
    pastSurgeries: ApiClinicalSurgeryItem[];
    familyHistory: string | null;
    smokingStatus: ApiPatientSmokingStatus | null;
    alcoholUse: ApiPatientAlcoholUse | null;
    physicalActivity: ApiPatientPhysicalActivity | null;
    generalClinicalNotes: string | null;
}
