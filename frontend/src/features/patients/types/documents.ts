export type PatientDocumentRouteSlug =
    'atestados' | 'receitas' | 'comparecimento' | 'acompanhamento';

export type PatientDocumentType =
    'medical_certificate' | 'prescription' | 'attendance_declaration' | 'companion_declaration';

export type MedicalCertificatePurpose =
    'work_leave' | 'school_leave' | 'physical_activity' | 'other';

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

export type DocumentSignatureTargetType = 'clinical_evolution' | 'patient_document' | 'budget_contract';
export type DocumentSignatureMethod = 'autentique' | 'upload';
export type DocumentSignatureStatus =
    | 'creating'
    | 'pending'
    | 'partially_signed'
    | 'signed'
    | 'rejected'
    | 'expired'
    | 'failed'
    | 'cancelled';
export type DocumentSignatureSignerRole = 'patient' | 'guardian' | 'professional';
export type DocumentSignatureSignerStatus = 'pending' | 'viewed' | 'signed' | 'rejected' | 'failed';

export interface ApiDocumentSignatureSigner {
    id: string;
    role: DocumentSignatureSignerRole;
    name: string;
    phoneLast4: string | null;
    status: DocumentSignatureSignerStatus;
    signatureUrl: string | null;
    waMeUrl: string | null;
    sentAt: string | null;
    viewedAt: string | null;
    signedAt: string | null;
    rejectedAt: string | null;
    rejectionReason: string | null;
}

export interface ApiDocumentSignature {
    id: string;
    targetType: DocumentSignatureTargetType;
    targetId: string;
    documentType: string;
    method: DocumentSignatureMethod;
    status: DocumentSignatureStatus;
    title: string;
    originalFilename: string;
    autentiqueSandbox: boolean;
    whatsappDeliveryMode: 'system' | 'wa_me';
    signedAt: string | null;
    lastError: string | null;
    createdAt: string;
    updatedAt: string;
    files: {
        originalUrl: string | null;
        signedUrl: string | null;
        certificateUrl: string | null;
    };
    signers: ApiDocumentSignatureSigner[];
}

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
    signature?: ApiDocumentSignature | null;
}

export interface SavedPrescriptionMedication {
    id: string;
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface SavePrescriptionMedicationPayload {
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
}

export interface UpdatePrescriptionMedicationPayload
    extends Partial<SavePrescriptionMedicationPayload> {
    expectedUpdatedAt?: string;
}

export interface PrescriptionMedicationsListQueryParams {
    page?: number;
    limit?: number;
    search?: string;
}

export interface PrescriptionMedicationsListResponse {
    medications: SavedPrescriptionMedication[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export type PatientDocumentCountsByType = Record<PatientDocumentType, number>;

export interface PatientDocumentsFilterParams {
    type?: PatientDocumentType;
    search?: string;
    page?: number;
    limit?: number;
}

export interface PatientDocumentsListResponse {
    documents: ApiPatientDocument[];
    meta: {
        total: number;
        page?: number;
        limit?: number;
        totalPages?: number;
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
