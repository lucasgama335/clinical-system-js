import {
    ALLOWED_COUNCIL_DOCUMENT_MIME_TYPES,
    COUNCIL_DOCUMENT_MAX_SIZE_BYTES,
    COUNCIL_DOCUMENT_MAX_SIZE_LABEL,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
    type AllowedCouncilDocumentMimeType,
} from '../constants/uploadConstants';

export type CouncilDocumentFileValidationResult =
    | {
          ok: true;
          mimeType: AllowedCouncilDocumentMimeType;
          originalFilename: string;
          sizeBytes: number;
      }
    | {
          ok: false;
          message: string;
      };

const EXTENSION_TO_MIME_TYPE: Readonly<Record<string, AllowedCouncilDocumentMimeType>> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    pdf: 'application/pdf',
};

function isAllowedCouncilDocumentMimeType(value: string): value is AllowedCouncilDocumentMimeType {
    return (ALLOWED_COUNCIL_DOCUMENT_MIME_TYPES as readonly string[]).includes(value);
}

function inferMimeTypeFromFilename(filename: string): AllowedCouncilDocumentMimeType | null {
    const lastDot = filename.lastIndexOf('.');
    if (lastDot < 0) return null;
    const extension = filename.slice(lastDot + 1).trim().toLowerCase();
    return EXTENSION_TO_MIME_TYPE[extension] ?? null;
}

function truncateFilename(rawName: string): string {
    const trimmed = rawName.replaceAll('\0', '').trim() || 'documento-conselho';
    if (trimmed.length <= UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH) {
        return trimmed;
    }
    const lastDot = trimmed.lastIndexOf('.');
    if (lastDot > 0 && trimmed.length - lastDot <= 16) {
        const ext = trimmed.slice(lastDot);
        const maxBase = UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH - ext.length;
        const base = trimmed.slice(0, maxBase).trim();
        return base.length > 0 ? `${base}${ext}` : 'documento-conselho';
    }
    return trimmed.slice(0, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH).trim() || 'documento-conselho';
}

export function validateCouncilDocumentFile(file: File): CouncilDocumentFileValidationResult {
    const declaredMime = file.type.trim().toLowerCase();
    const normalizedMime = declaredMime || inferMimeTypeFromFilename(file.name) || '';

    if (!isAllowedCouncilDocumentMimeType(normalizedMime)) {
        return {
            ok: false,
            message: 'Formato inválido. Selecione um arquivo PDF ou uma imagem JPEG, PNG ou WebP.',
        };
    }
    if (file.size <= 0) {
        return { ok: false, message: 'O arquivo selecionado está vazio.' };
    }
    if (file.size > COUNCIL_DOCUMENT_MAX_SIZE_BYTES) {
        return {
            ok: false,
            message: `O arquivo excede o limite máximo de ${COUNCIL_DOCUMENT_MAX_SIZE_LABEL}.`,
        };
    }
    return {
        ok: true,
        mimeType: normalizedMime,
        originalFilename: truncateFilename(file.name),
        sizeBytes: file.size,
    };
}
