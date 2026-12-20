import {
    ALLOWED_AVATAR_MIME_TYPES,
    AVATAR_MAX_SIZE_BYTES,
    AVATAR_MAX_SIZE_LABEL,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
    type AllowedAvatarMimeType,
} from '../constants/uploadConstants';

export type AvatarFileValidationResult =
    | {
          ok: true;
          mimeType: AllowedAvatarMimeType;
          originalFilename: string;
          sizeBytes: number;
      }
    | {
          ok: false;
          message: string;
      };

function isAllowedAvatarMimeType(value: string): value is AllowedAvatarMimeType {
    return (ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(value);
}

function truncateFilename(rawName: string): string {
    const trimmed = rawName.replaceAll('\0', '').trim() || 'avatar';
    if (trimmed.length <= UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH) {
        return trimmed;
    }

    const lastDot = trimmed.lastIndexOf('.');
    if (lastDot > 0 && trimmed.length - lastDot <= 16) {
        const ext = trimmed.slice(lastDot);
        const maxBase = UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH - ext.length;
        const base = trimmed.slice(0, maxBase).trim();
        return base.length > 0 ? `${base}${ext}` : 'avatar';
    }

    return trimmed.slice(0, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH).trim() || 'avatar';
}

export function validateAvatarFile(file: File): AvatarFileValidationResult {
    const normalizedMime = file.type.trim().toLowerCase();

    if (!isAllowedAvatarMimeType(normalizedMime)) {
        return {
            ok: false,
            message: 'Formato inválido. Selecione uma imagem JPEG, PNG ou WebP.',
        };
    }

    if (file.size <= 0) {
        return {
            ok: false,
            message: 'O arquivo selecionado está vazio.',
        };
    }

    if (file.size > AVATAR_MAX_SIZE_BYTES) {
        return {
            ok: false,
            message: `A imagem excede o limite máximo de ${AVATAR_MAX_SIZE_LABEL}.`,
        };
    }

    return {
        ok: true,
        mimeType: normalizedMime,
        originalFilename: truncateFilename(file.name),
        sizeBytes: file.size,
    };
}
