import type { PatientFileKind, patientFiles } from '@/database/schema';

export type PatientFileRecord = typeof patientFiles.$inferSelect;
export type { PatientFileKind };

export interface PatientFileView {
    id: string;
    patientId: string;
    uploadId: string;
    title: string | null;
    description: string | null;
    originalFilename: string;
    mimeType: string;
    kind: PatientFileKind;
    sizeBytes: number;
    contentUrl: string;
    uploadedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface PatientFilesListFilters {
    search?: string;
    kind?: PatientFileKind;
    page: number;
    limit: number;
}

export interface PatientFilesListResult {
    files: PatientFileView[];
    total: number;
}

export interface CreatePatientFileInput {
    patientId: string;
    uploadId: string;
    title: string | null;
    description: string | null;
    originalFilename: string;
    mimeType: string;
    kind: PatientFileKind;
    sizeBytes: number;
    uploadedById: string | null;
    uploadedByName: string | null;
}
