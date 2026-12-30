import type { DocumentSignatureSummaryDTO } from '@/modules/document-signatures/document-signatures.types';
import {
    AttendanceDeclarationPayloadJson,
    CompanionDeclarationPayloadJson,
    MedicalCertificatePayloadJson,
    patientDocuments,
    patientDocumentType,
    PatientDocumentPayloadJson,
    PrescriptionItemJson,
    PrescriptionPayloadJson,
} from '@/database/schema';

export type PatientDocumentType = (typeof patientDocumentType.enumValues)[number];
export type PatientDocumentRecord = typeof patientDocuments.$inferSelect;

export type {
    AttendanceDeclarationPayloadJson,
    CompanionDeclarationPayloadJson,
    MedicalCertificatePayloadJson,
    PatientDocumentPayloadJson,
    PrescriptionItemJson,
    PrescriptionPayloadJson,
};

export interface PatientDocumentItem {
    id: string;
    patientId: string;
    type: PatientDocumentType;
    title: string;
    issuedAt: Date;
    professional: {
        id: string | null;
        name: string;
        council: string | null;
    };
    department: {
        id: string | null;
        name: string | null;
    } | null;
    payload: PatientDocumentPayloadJson;
    updatedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: Date;
    updatedAt: Date;
    signature?: DocumentSignatureSummaryDTO | null;
}

export type PatientDocumentCountsByType = Record<PatientDocumentType, number>;

export interface PatientDocumentsListFilters {
    type?: PatientDocumentType;
    search?: string;
    page?: number;
    limit: number;
}

export interface PatientDocumentsListResponse {
    documents: PatientDocumentItem[];
    meta: {
        total: number;
        page?: number;
        limit?: number;
        totalPages?: number;
        countsByType: PatientDocumentCountsByType;
    };
}

export interface CreatePatientDocumentPersistenceInput {
    patientId: string;
    type: PatientDocumentType;
    title: string;
    issuedAt: Date;
    professionalId: string | null;
    professionalName: string;
    professionalCouncil: string | null;
    departmentId: string | null;
    departmentName: string | null;
    payload: PatientDocumentPayloadJson;
}

export interface UpdatePatientDocumentPersistenceInput {
    title: string;
    issuedAt: Date;
    professionalCouncil: string | null;
    departmentId: string | null;
    departmentName: string | null;
    payload: PatientDocumentPayloadJson;
    updatedById: string;
    updatedByName: string;
}
