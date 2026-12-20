import crypto from 'node:crypto';
import { UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH, UPLOAD_POLICIES, UPLOAD_STORAGE_KEY_MAX_LENGTH, type UploadPurpose } from '../policies/uploads.policies';

const DEFAULT_FALLBACK_FILENAME = 'arquivo';
const STORAGE_EXTENSION_PATTERN = /^[a-z0-9]{1,10}$/;

function stripControlAndBidiChars(value: string): string {
    let result = '';

    for (const char of value) {
        const code = char.codePointAt(0);
        if (code === undefined) {
            continue;
        }

        const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
        const isBidiOverride = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);

        if (isControl) {
            result += ' ';
            continue;
        }

        if (!isBidiOverride) {
            result += char;
        }
    }

    return result;
}

export function sanitizeOriginalFilename(rawFilename: string): string {
    const normalized = stripControlAndBidiChars(rawFilename.normalize('NFC'));

    const segments = normalized
        .split(/[/\\]/)
        .map((segment) => segment.trim())
        .filter((segment) => segment.length > 0);
    const baseName = segments.length > 0 ? segments[segments.length - 1] : '';

    const cleaned = baseName
        .replace(/[<>:"|?*;]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/^\.+/, '')
        .trim();

    if (cleaned.length === 0) {
        return DEFAULT_FALLBACK_FILENAME;
    }

    if (cleaned.length <= UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH) {
        return cleaned;
    }

    const lastDotIndex = cleaned.lastIndexOf('.');
    const extensionLength = cleaned.length - lastDotIndex;
    const hasReasonableExtension = lastDotIndex > 0 && extensionLength > 1 && extensionLength <= 16;

    if (!hasReasonableExtension) {
        return cleaned.slice(0, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH).trim() || DEFAULT_FALLBACK_FILENAME;
    }

    const extension = cleaned.slice(lastDotIndex);
    const maxBaseLength = UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH - extension.length;
    const truncatedBase = cleaned.slice(0, lastDotIndex).slice(0, maxBaseLength).trim();

    return truncatedBase.length > 0 ? `${truncatedBase}${extension}` : DEFAULT_FALLBACK_FILENAME;
}

export function buildStorageKey(purpose: UploadPurpose, extension: string, referenceDate: Date = new Date()): string {
    if (!Object.prototype.hasOwnProperty.call(UPLOAD_POLICIES, purpose)) {
        throw new Error(`Finalidade de upload inválida: "${String(purpose)}".`);
    }

    const normalizedExtension = extension.trim().toLowerCase().replace(/^\./, '');
    if (!STORAGE_EXTENSION_PATTERN.test(normalizedExtension)) {
        throw new Error('Extensão de arquivo inválida para geração de storageKey.');
    }

    if (!Number.isFinite(referenceDate.getTime())) {
        throw new Error('Data de referência inválida para geração de storageKey.');
    }

    const year = String(referenceDate.getUTCFullYear());
    const month = String(referenceDate.getUTCMonth() + 1).padStart(2, '0');
    const objectId = crypto.randomUUID();
    const storageKey = `${purpose}/${year}/${month}/${objectId}.${normalizedExtension}`;

    if (storageKey.length > UPLOAD_STORAGE_KEY_MAX_LENGTH) {
        throw new Error('Chave de armazenamento gerada excede o limite permitido.');
    }

    return storageKey;
}

export function computeSha256(data: Buffer | Uint8Array): string {
    return crypto.createHash('sha256').update(data).digest('hex');
}

export function buildUploadContentUrl(uploadId: string): string {
    const trimmed = uploadId.trim();
    if (trimmed.length === 0) {
        throw new Error('ID do upload inválido para geração de URL de conteúdo.');
    }

    return `/api/uploads/${encodeURIComponent(trimmed)}/content`;
}
