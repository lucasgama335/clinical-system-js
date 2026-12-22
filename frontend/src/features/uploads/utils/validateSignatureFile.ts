import {
    ALLOWED_SIGNATURE_FILE_MIME_TYPES,
    SIGNATURE_FILE_MAX_SIZE_BYTES,
    SIGNATURE_FILE_MAX_SIZE_LABEL,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
    type AllowedSignatureFileMimeType,
} from '../constants/uploadConstants';

export type SignatureFileValidationResult =
    | {
          ok: true;
          mimeType: AllowedSignatureFileMimeType;
          originalFilename: string;
          sizeBytes: number;
      }
    | {
          ok: false;
          message: string;
      };

function isAllowedSignatureMimeType(value: string): value is AllowedSignatureFileMimeType {
    return (ALLOWED_SIGNATURE_FILE_MIME_TYPES as readonly string[]).includes(value);
}

function truncateFilename(rawName: string): string {
    const trimmed = rawName.replaceAll('\0', '').trim() || 'documento-assinado';
    if (trimmed.length <= UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH) {
        return trimmed;
    }
    const lastDot = trimmed.lastIndexOf('.');
    if (lastDot > 0 && trimmed.length - lastDot <= 16) {
        const ext = trimmed.slice(lastDot);
        const maxBase = UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH - ext.length;
        const base = trimmed.slice(0, maxBase).trim();
        return base.length > 0 ? `${base}${ext}` : 'documento-assinado';
    }
    return trimmed.slice(0, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH).trim() || 'documento-assinado';
}

export function validateSignatureFile(file: File): SignatureFileValidationResult {
    const normalizedMime = file.type.trim().toLowerCase();
    if (!isAllowedSignatureMimeType(normalizedMime)) {
        return {
            ok: false,
            message: 'Formato inválido. Selecione um arquivo PDF ou uma imagem JPEG, PNG ou WebP.',
        };
    }
    if (file.size <= 0) {
        return { ok: false, message: 'O arquivo selecionado está vazio.' };
    }
    if (file.size > SIGNATURE_FILE_MAX_SIZE_BYTES) {
        return {
            ok: false,
            message: `O arquivo excede o limite máximo de ${SIGNATURE_FILE_MAX_SIZE_LABEL}.`,
        };
    }
    return {
        ok: true,
        mimeType: normalizedMime,
        originalFilename: truncateFilename(file.name),
        sizeBytes: file.size,
    };
}
