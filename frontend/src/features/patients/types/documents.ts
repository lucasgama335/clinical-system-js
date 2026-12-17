export type PatientDocumentType =
    | 'medical_certificate'
    | 'prescription'
    | 'attendance_declaration'
    | 'companion_declaration';

export type PatientDocumentRouteSlug =
    | 'atestados'
    | 'receitas'
    | 'comparecimento'
    | 'acompanhamento';

export type MedicalCertificatePurpose =
    | 'work_leave'
    | 'school_leave'
    | 'physical_activity'
    | 'other';

export type PrescriptionKind = 'simple' | 'special_control';

export interface MedicalCertificatePayload {
    purpose: MedicalCertificatePurpose;
    daysOff: number | null;
    startDate: string;
    cidCode: string | null;
    includeCid: boolean;
    observations: string | null;
}

export interface PrescriptionItem {
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
}

export interface PrescriptionPayload {
    prescriptionKind: PrescriptionKind;
    items: PrescriptionItem[];
    generalInstructions: string | null;
}

export interface AttendanceDeclarationPayload {
    attendanceDate: string;
    arrivalTime: string;
    departureTime: string;
    reason: string | null;
    observations: string | null;
}

export interface CompanionDeclarationPayload {
    companionName: string;
    companionCpf: string | null;
    companionRelationship: string | null;
    attendanceDate: string;
    arrivalTime: string;
    departureTime: string;
    observations: string | null;
}

export type PatientDocumentPayload =
    | MedicalCertificatePayload
    | PrescriptionPayload
    | AttendanceDeclarationPayload
    | CompanionDeclarationPayload;

export interface ApiPatientDocument {
    id: string;
    patientId: string;
    type: PatientDocumentType;
    title: string;
    issuedAt: string;
    professional: {
        id: string | null;
        name: string;
        council: string | null;
    };
    department: {
        id: string | null;
        name: string | null;
    } | null;
    payload: PatientDocumentPayload;
    updatedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: string;
    updatedAt: string;
}

export type PatientDocumentCountsByType = Record<PatientDocumentType, number>;

export interface PatientDocumentsFilterParams {
    type?: PatientDocumentType;
    search?: string;
    limit?: number;
}

export interface PatientDocumentsListResponse {
    documents: ApiPatientDocument[];
    meta: {
        total: number;
        countsByType: PatientDocumentCountsByType;
    };
}

export type SavePatientDocumentPayload =
    | ({
          type: 'medical_certificate';
          title?: string | null;
          issuedAt?: string;
          professionalCouncil?: string | null;
          departmentId?: string | null;
      } & MedicalCertificatePayload)
    | ({
          type: 'prescription';
          title?: string | null;
          issuedAt?: string;
          professionalCouncil?: string | null;
          departmentId?: string | null;
      } & PrescriptionPayload)
    | ({
          type: 'attendance_declaration';
          title?: string | null;
          issuedAt?: string;
          professionalCouncil?: string | null;
          departmentId?: string | null;
      } & AttendanceDeclarationPayload)
    | ({
          type: 'companion_declaration';
          title?: string | null;
          issuedAt?: string;
          professionalCouncil?: string | null;
          departmentId?: string | null;
      } & CompanionDeclarationPayload);
