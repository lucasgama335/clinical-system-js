export const UPLOAD_PURPOSES = {
    USER_AVATAR: 'user_avatar',
    PATIENT_AVATAR: 'patient_avatar',
    DOCUMENT_SIGNATURE_FILE: 'document_signature_file',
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
export const UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH = 255;

export const LOCAL_UPLOAD_TIMEOUT_MS = 30_000;
export const S3_UPLOAD_TIMEOUT_MS = 60_000;
