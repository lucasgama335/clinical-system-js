export const UPLOAD_PURPOSES = {
    USER_AVATAR: 'user_avatar',
    PATIENT_AVATAR: 'patient_avatar',
    DOCUMENT_SIGNATURE_FILE: 'document_signature_file',
    PATIENT_FILE: 'patient_file',
    BUDGET_CONTRACT_FILE: 'budget_contract_file',
    PROFESSIONAL_COUNCIL_DOCUMENT: 'professional_council_document',
} as const;

export type UploadPurpose = (typeof UPLOAD_PURPOSES)[keyof typeof UPLOAD_PURPOSES];

export const ALLOWED_AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type AllowedAvatarMimeType = (typeof ALLOWED_AVATAR_MIME_TYPES)[number];

export const AVATAR_ACCEPT_ATTRIBUTE = ALLOWED_AVATAR_MIME_TYPES.join(',');

export const AVATAR_MAX_SIZE_BYTES = 5 * 1024 * 1024;
export const AVATAR_MAX_SIZE_LABEL = '5 MB';

export const ALLOWED_SIGNATURE_FILE_MIME_TYPES = [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
] as const;

export type AllowedSignatureFileMimeType = (typeof ALLOWED_SIGNATURE_FILE_MIME_TYPES)[number];

export const SIGNATURE_FILE_ACCEPT_ATTRIBUTE =
    '.pdf,application/pdf,image/jpeg,image/png,image/webp';
export const SIGNATURE_FILE_MAX_SIZE_BYTES = 20 * 1024 * 1024;
export const SIGNATURE_FILE_MAX_SIZE_LABEL = '20 MB';

export const DOCX_MIME_TYPE =
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const ALLOWED_PATIENT_FILE_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    DOCX_MIME_TYPE,
] as const;

export type AllowedPatientFileMimeType = (typeof ALLOWED_PATIENT_FILE_MIME_TYPES)[number];

export const ALLOWED_COUNCIL_DOCUMENT_MIME_TYPES = [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
] as const;

export type AllowedCouncilDocumentMimeType = (typeof ALLOWED_COUNCIL_DOCUMENT_MIME_TYPES)[number];

export const COUNCIL_DOCUMENT_ACCEPT_ATTRIBUTE =
    '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
export const COUNCIL_DOCUMENT_MAX_SIZE_BYTES = 10 * 1024 * 1024;
export const COUNCIL_DOCUMENT_MAX_SIZE_LABEL = '10 MB';

export const PATIENT_FILE_MAX_SIZE_BYTES = 20 * 1024 * 1024;
export const PATIENT_FILE_MAX_SIZE_LABEL = '20 MB';
export const PATIENT_FILE_ACCEPT_ATTRIBUTE = [
    '.jpg',
    '.jpeg',
    '.png',
    '.webp',
    '.pdf',
    '.docx',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    DOCX_MIME_TYPE,
].join(',');
export const UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH = 255;

export const LOCAL_UPLOAD_TIMEOUT_MS = 30_000;
export const S3_UPLOAD_TIMEOUT_MS = 60_000;
