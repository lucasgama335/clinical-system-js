import {
    OdontogramDentitionMode,
    OdontogramSurfaceCondition,
    OdontogramToothStatus,
    patientOdontograms,
    PatientOdontogramSurfacesJson,
    PatientOdontogramTeethMapJson,
    PatientOdontogramToothJson,
} from '@/database/schema';

export type PatientOdontogramRecord = typeof patientOdontograms.$inferSelect;

export type {
    OdontogramDentitionMode,
    OdontogramSurfaceCondition,
    OdontogramToothStatus,
    PatientOdontogramSurfacesJson,
    PatientOdontogramTeethMapJson,
    PatientOdontogramToothJson,
};

export interface PatientOdontogramView {
    id: string;
    patientId: string;
    title: string;
    recordedAt: Date;
    dentitionMode: OdontogramDentitionMode;
    teeth: PatientOdontogramTeethMapJson;
    generalNotes: string | null;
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

export interface CreatePatientOdontogramPersistenceInput {
    patientId: string;
    title: string;
    recordedAt: Date;
    dentitionMode: OdontogramDentitionMode;
    teeth: PatientOdontogramTeethMapJson;
    generalNotes: string | null;
    createdById: string;
    createdByName: string;
    updatedById: string;
    updatedByName: string;
}

export interface UpdatePatientOdontogramPersistenceInput {
    title: string;
    recordedAt: Date;
    dentitionMode: OdontogramDentitionMode;
    teeth: PatientOdontogramTeethMapJson;
    generalNotes: string | null;
    updatedById: string;
    updatedByName: string;
}
