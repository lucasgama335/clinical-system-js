import {
    ALLOWED_PATIENT_FILE_MIME_TYPES,
    DOCX_MIME_TYPE,
    PATIENT_FILE_MAX_SIZE_BYTES,
    PATIENT_FILE_MAX_SIZE_LABEL,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
    type AllowedPatientFileMimeType,
} from '../constants/uploadConstants';

export type PatientFileValidationResult =
    | {
          ok: true;
          mimeType: AllowedPatientFileMimeType;
          originalFilename: string;
          sizeBytes: number;
      }
    | {
          ok: false;
          message: string;
      };

const EXTENSION_TO_MIME_TYPE: Readonly<Record<string, AllowedPatientFileMimeType>> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    pdf: 'application/pdf',
    docx: DOCX_MIME_TYPE,
};

function isAllowedPatientFileMimeType(value: string): value is AllowedPatientFileMimeType {
    return (ALLOWED_PATIENT_FILE_MIME_TYPES as readonly string[]).includes(value);
}

function inferMimeTypeFromFilename(filename: string): AllowedPatientFileMimeType | null {
    const lastDot = filename.lastIndexOf('.');
    if (lastDot < 0) {
        return null;
    }
    const extension = filename.slice(lastDot + 1).trim().toLowerCase();
    return EXTENSION_TO_MIME_TYPE[extension] ?? null;
}

function truncateFilename(rawName: string): string {
    const trimmed = rawName.replaceAll('\0', '').trim() || 'arquivo';
    if (trimmed.length <= UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH) {
        return trimmed;
    }

    const lastDot = trimmed.lastIndexOf('.');
    if (lastDot > 0 && trimmed.length - lastDot <= 16) {
        const ext = trimmed.slice(lastDot);
        const maxBase = UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH - ext.length;
        const base = trimmed.slice(0, maxBase).trim();
        return base.length > 0 ? `${base}${ext}` : 'arquivo';
    }

    return trimmed.slice(0, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH).trim() || 'arquivo';
}

export function validatePatientFile(file: File): PatientFileValidationResult {
    const declaredMime = file.type.trim().toLowerCase();
    const normalizedMime = declaredMime || inferMimeTypeFromFilename(file.name) || '';

    if (!isAllowedPatientFileMimeType(normalizedMime)) {
        return {
            ok: false,
            message: 'Formato inválido. Selecione uma imagem JPEG, PNG ou WebP, um PDF ou um DOCX.',
        };
    }

    if (file.size <= 0) {
        return { ok: false, message: 'O arquivo selecionado está vazio.' };
    }

    if (file.size > PATIENT_FILE_MAX_SIZE_BYTES) {
        return {
            ok: false,
            message: `O arquivo excede o limite máximo de ${PATIENT_FILE_MAX_SIZE_LABEL}.`,
        };
    }

    return {
        ok: true,
        mimeType: normalizedMime,
        originalFilename: truncateFilename(file.name),
        sizeBytes: file.size,
    };
}
