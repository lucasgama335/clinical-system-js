import type { uploadPurpose, uploadStatus, uploadStorageDriver } from '@/database/schemas/uploads.schema';

export type UploadPurpose = (typeof uploadPurpose.enumValues)[number];
export type UploadStatus = (typeof uploadStatus.enumValues)[number];
export type UploadStorageDriver = (typeof uploadStorageDriver.enumValues)[number];

export type UploadOwnerEntityType = 'user' | 'patient';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MIME_TYPE_TO_EXTENSION: Readonly<Record<AllowedImageMimeType, string>> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
};

export const AVATAR_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MiB (5.242.880 bytes)
export const UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH = 255;
export const UPLOAD_STORAGE_KEY_MAX_LENGTH = 512;

export interface ImageProcessingPolicy {
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly quality: number;
    readonly outputMimeType: AllowedImageMimeType;
    readonly outputExtension: string;
    readonly maxInputPixels: number;
}

export interface UploadPolicy {
    readonly purpose: UploadPurpose;
    readonly ownerEntityType: UploadOwnerEntityType;
    readonly maxSizeBytes: number;
    readonly allowedMimeTypes: readonly string[];
    readonly imageProcessing: ImageProcessingPolicy | null;
}

export const AVATAR_IMAGE_PROCESSING: ImageProcessingPolicy = {
    maxWidth: 512,
    maxHeight: 512,
    quality: 82,
    outputMimeType: 'image/webp',
    outputExtension: 'webp',
    maxInputPixels: 25_000_000, // ~25 MP: cobre fotos comuns de celular e barra decompression bombs
};

export const UPLOAD_POLICIES: Readonly<Record<UploadPurpose, UploadPolicy>> = {
    user_avatar: {
        purpose: 'user_avatar',
        ownerEntityType: 'user',
        maxSizeBytes: AVATAR_MAX_SIZE_BYTES,
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        imageProcessing: AVATAR_IMAGE_PROCESSING,
    },
    patient_avatar: {
        purpose: 'patient_avatar',
        ownerEntityType: 'patient',
        maxSizeBytes: AVATAR_MAX_SIZE_BYTES,
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        imageProcessing: AVATAR_IMAGE_PROCESSING,
    },
};

export function getUploadPolicy(purpose: UploadPurpose): UploadPolicy {
    return UPLOAD_POLICIES[purpose];
}

export function isMimeTypeAllowed(policy: UploadPolicy, mimeType: string): boolean {
    const normalized = mimeType.trim().toLowerCase();
    return policy.allowedMimeTypes.includes(normalized);
}

export function getExtensionForMimeType(mimeType: string): string | null {
    const normalized = mimeType.trim().toLowerCase();

    if (Object.prototype.hasOwnProperty.call(MIME_TYPE_TO_EXTENSION, normalized)) {
        return MIME_TYPE_TO_EXTENSION[normalized as AllowedImageMimeType];
    }

    return null;
}
