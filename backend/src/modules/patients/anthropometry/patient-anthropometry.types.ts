import {
    AnthropometrySkinfoldProtocol,
    patientAnthropometricAssessments,
    PatientAnthropometryBioimpedanceJson,
    PatientAnthropometryCircumferencesJson,
    PatientAnthropometryMeasurementsJson,
    PatientAnthropometrySkinfoldsJson,
} from '@/database/schema';

export type PatientAnthropometryRecord = typeof patientAnthropometricAssessments.$inferSelect;

export type {
    AnthropometrySkinfoldProtocol,
    PatientAnthropometryBioimpedanceJson,
    PatientAnthropometryCircumferencesJson,
    PatientAnthropometryMeasurementsJson,
    PatientAnthropometrySkinfoldsJson,
};

export interface PatientAnthropometryView {
    id: string;
    patientId: string;
    title: string;
    recordedAt: Date;
    measurements: PatientAnthropometryMeasurementsJson;
    notes: string | null;
    createdBy: {
        id: string | null;
        name: string;
    } | null;
    updatedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface CreatePatientAnthropometryPersistenceInput {
    patientId: string;
    title: string;
    recordedAt: Date;
    measurements: PatientAnthropometryMeasurementsJson;
    notes: string | null;
    createdById: string;
    createdByName: string;
    updatedById: string;
    updatedByName: string;
}

export interface UpdatePatientAnthropometryPersistenceInput {
    title: string;
    recordedAt: Date;
    measurements: PatientAnthropometryMeasurementsJson;
    notes: string | null;
    updatedById: string;
    updatedByName: string;
}
