import { AppError } from '@/common/exceptions/AppError';
import sharp from 'sharp';
import { DOCX_MIME_TYPE } from '../policies/uploads.policies';

const PDF_SIGNATURE = Buffer.from('%PDF-');
const ZIP_SIGNATURES = [
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    Buffer.from([0x50, 0x4b, 0x07, 0x08]),
];
const DOCX_CONTENT_TYPES_MARKER = Buffer.from('[Content_Types].xml');
const DOCX_WORD_MARKER = Buffer.from('word/');

function startsWithSignature(buffer: Buffer, signature: Buffer): boolean {
    return buffer.byteLength >= signature.byteLength && buffer.subarray(0, signature.byteLength).equals(signature);
}

function expectedImageFormat(mimeType: string): 'jpeg' | 'png' | 'webp' | null {
    if (mimeType === 'image/jpeg') return 'jpeg';
    if (mimeType === 'image/png') return 'png';
    if (mimeType === 'image/webp') return 'webp';
    return null;
}

export async function validatePatientFileContent(buffer: Buffer, declaredMimeType: string): Promise<void> {
    const mimeType = declaredMimeType.trim().toLowerCase();

    if (mimeType === 'application/pdf') {
        if (!startsWithSignature(buffer, PDF_SIGNATURE)) {
            throw new AppError('O conteúdo do arquivo não corresponde a um PDF válido.', 415, 'UPLOAD_MIME_MISMATCH');
        }
        return;
    }

    if (mimeType === DOCX_MIME_TYPE) {
        const hasZipSignature = ZIP_SIGNATURES.some((signature) => startsWithSignature(buffer, signature));
        if (!hasZipSignature || !buffer.includes(DOCX_CONTENT_TYPES_MARKER) || !buffer.includes(DOCX_WORD_MARKER)) {
            throw new AppError('O conteúdo do arquivo não corresponde a um documento DOCX válido.', 415, 'UPLOAD_MIME_MISMATCH');
        }
        return;
    }

    const format = expectedImageFormat(mimeType);
    if (!format) {
        throw new AppError('Tipo de arquivo não suportado para arquivos do paciente.', 415, 'UPLOAD_UNSUPPORTED_FORMAT');
    }

    let metadata: sharp.Metadata;
    try {
        metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    } catch {
        throw new AppError('Não foi possível processar a imagem enviada. Ela pode estar corrompida.', 400, 'UPLOAD_CORRUPTED_IMAGE');
    }

    if (metadata.format !== format) {
        throw new AppError('O conteúdo do arquivo não corresponde ao formato de imagem informado.', 415, 'UPLOAD_MIME_MISMATCH');
    }
}
