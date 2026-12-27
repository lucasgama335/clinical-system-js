import {
    patientTomographyImportArtifacts,
    patientTomographyImports,
    patientTomographyInstances,
    patientTomographySeries,
    patientTomographies,
    type PatientTomographyAnnotationJson,
    type uploadStorageDriver,
} from '@/database/schema';

export type PatientTomographyAnnotation = PatientTomographyAnnotationJson;

export type PatientTomographyRecord = typeof patientTomographies.$inferSelect;
export type PatientTomographySeriesRecord = typeof patientTomographySeries.$inferSelect;
export type PatientTomographyInstanceRecord = typeof patientTomographyInstances.$inferSelect;
export type PatientTomographyImportRecord = typeof patientTomographyImports.$inferSelect;
export type PatientTomographyImportArtifactRecord = typeof patientTomographyImportArtifacts.$inferSelect;
export type PatientTomographyImportStatus = (typeof patientTomographyImports.status.enumValues)[number];
export type TomographyStorageDriver = (typeof uploadStorageDriver.enumValues)[number];

export interface PatientTomographyView {
    id: string;
    patientId: string;
    studyInstanceUid: string;
    title: string;
    description: string | null;
    modality: string | null;
    studyDate: string | null;
    bodyPartExamined: string | null;
    dicomPatientName: string | null;
    dicomPatientId: string | null;
    hasPatientDataMismatch: boolean;
    seriesCount: number;
    instanceCount: number;
    totalSizeBytes: number;
    uploadedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface PatientTomographyInstanceView {
    id: string;
    instanceNumber: number | null;
    imagePositionPatient: number[] | null;
}

export interface PatientTomographySeriesView {
    id: string;
    seriesInstanceUid: string;
    description: string | null;
    protocolName: string | null;
    modality: string | null;
    seriesNumber: number | null;
    bodyPartExamined: string | null;
    sliceThickness: number | null;
    rows: number | null;
    columns: number | null;
    instanceCount: number;
    instances: PatientTomographyInstanceView[];
}

export interface PatientTomographyDetailView extends Omit<PatientTomographyView, 'seriesCount' | 'instanceCount'> {
    series: PatientTomographySeriesView[];
    annotations: PatientTomographyAnnotation[];
}

export interface PatientTomographyImportView {
    id: string;
    patientId: string;
    status: PatientTomographyImportStatus;
    title: string;
    originalFilename: string;
    errorCode: string | null;
    errorMessage: string | null;
    resultSummary: Record<string, unknown> | null;
    createdAt: Date;
    updatedAt: Date;
    completedAt: Date | null;
    expiresAt: Date | null;
}

export interface PatientTomographyInstanceFileRecord {
    instanceId: string;
    tomographyId: string;
    patientId: string;
    storageDriver: TomographyStorageDriver;
    storageKey: string;
    sizeBytes: number;
    sopInstanceUid: string;
}

export interface CreateTomographyImportInput {
    patientId: string;
    title: string;
    originalFilename: string;
    archiveStorageDriver: TomographyStorageDriver;
    archiveStorageKey: string;
    archiveSizeBytes: number;
    requestedById: string;
    expiresAt: Date;
}

export interface ParsedTomographyInstanceInput {
    sopInstanceUid: string;
    instanceNumber: number | null;
    imagePositionPatient: number[] | null;
    storageDriver: TomographyStorageDriver;
    storageKey: string;
    sizeBytes: number;
}

export interface ParsedTomographySeriesInput {
    seriesInstanceUid: string;
    description: string | null;
    protocolName: string | null;
    modality: string | null;
    seriesNumber: number | null;
    bodyPartExamined: string | null;
    sliceThickness: number | null;
    rows: number | null;
    columns: number | null;
    instances: ParsedTomographyInstanceInput[];
}

export interface ParsedTomographyStudyInput {
    studyInstanceUid: string;
    title: string;
    description: string | null;
    modality: string | null;
    studyDate: string | null;
    bodyPartExamined: string | null;
    dicomPatientName: string | null;
    dicomPatientId: string | null;
    hasPatientDataMismatch: boolean;
    series: ParsedTomographySeriesInput[];
}

export interface PersistImportedStudiesResult {
    studyIds: string[];
    referencedStorageKeys: Set<string>;
    seriesCount: number;
    instanceCount: number;
    skippedDuplicateInstances: number;
}
