import sharp from 'sharp';
import type { AllowedImageMimeType, ImageProcessingPolicy } from '../policies/uploads.policies';

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const WEBP_RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_FORMAT_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const;

const PIXEL_LIMIT_ERROR_PATTERN = /pixel limit/i;
const CORRUPTED_IMAGE_ERROR_PATTERN =
    /unsupported image format|input buffer contains unsupported|corrupt|truncated|premature end|bad seek|invalid image|vips(?:jpeg|png|webp)|(?:png|jpeg|webp)load|read error|unable to decode|decode error|zlib error|no more data/i;

export type InvalidImageErrorCode = 'EMPTY_IMAGE' | 'UNSUPPORTED_FORMAT' | 'MIME_MISMATCH' | 'IMAGE_TOO_LARGE' | 'CORRUPTED_IMAGE';

export class InvalidImageError extends Error {
    readonly code: InvalidImageErrorCode;

    constructor(code: InvalidImageErrorCode, message: string) {
        super(message);
        this.name = 'InvalidImageError';
        this.code = code;
    }
}

export interface ProcessImageInput {
    buffer: Buffer;
    declaredMimeType: string;
    policy: ImageProcessingPolicy;
}

export interface ProcessedImageResult {
    buffer: Buffer;
    mimeType: AllowedImageMimeType;
    extension: string;
    sizeBytes: number;
    width: number;
    height: number;
}

function matchesBytes(buffer: Uint8Array, signature: readonly number[], offset = 0): boolean {
    if (buffer.length < offset + signature.length) {
        return false;
    }

    for (let i = 0; i < signature.length; i += 1) {
        if (buffer[offset + i] !== signature[i]) {
            return false;
        }
    }

    return true;
}

function mapSharpFormatToMime(format: string | undefined): AllowedImageMimeType | null {
    switch (format) {
        case 'jpeg':
            return 'image/jpeg';
        case 'png':
            return 'image/png';
        case 'webp':
            return 'image/webp';
        default:
            return null;
    }
}

function classifySharpError(error: unknown): InvalidImageError | null {
    if (!(error instanceof Error)) {
        return null;
    }

    if (PIXEL_LIMIT_ERROR_PATTERN.test(error.message)) {
        return new InvalidImageError('IMAGE_TOO_LARGE', 'A imagem excede o limite de resolução permitido.');
    }

    if (CORRUPTED_IMAGE_ERROR_PATTERN.test(error.message)) {
        return new InvalidImageError('CORRUPTED_IMAGE', 'O arquivo enviado não é uma imagem válida ou está corrompido.');
    }

    return null;
}

export function detectImageMimeType(buffer: Buffer | Uint8Array): AllowedImageMimeType | null {
    if (matchesBytes(buffer, PNG_SIGNATURE)) {
        return 'image/png';
    }

    if (matchesBytes(buffer, JPEG_SIGNATURE)) {
        return 'image/jpeg';
    }

    if (matchesBytes(buffer, WEBP_RIFF_SIGNATURE, 0) && matchesBytes(buffer, WEBP_FORMAT_SIGNATURE, 8)) {
        return 'image/webp';
    }

    return null;
}

export async function processImage(input: ProcessImageInput): Promise<ProcessedImageResult> {
    if (input.buffer.byteLength === 0) {
        throw new InvalidImageError('EMPTY_IMAGE', 'O arquivo de imagem está vazio.');
    }

    const normalizedDeclaredMimeType = input.declaredMimeType.trim().toLowerCase();
    const detectedMimeType = detectImageMimeType(input.buffer);

    if (!detectedMimeType) {
        throw new InvalidImageError('UNSUPPORTED_FORMAT', 'Formato de imagem não suportado. Envie uma imagem JPEG, PNG ou WebP.');
    }

    if (detectedMimeType !== normalizedDeclaredMimeType) {
        throw new InvalidImageError('MIME_MISMATCH', 'O conteúdo do arquivo não corresponde ao tipo informado.');
    }

    const { policy } = input;

    try {
        const pipeline = sharp(input.buffer, {
            limitInputPixels: policy.maxInputPixels,
            failOn: 'truncated',
            animated: false,
            pages: 1,
        });

        const metadata = await pipeline.metadata();
        const decodedMimeType = mapSharpFormatToMime(metadata.format);

        if (!decodedMimeType) {
            throw new InvalidImageError('UNSUPPORTED_FORMAT', 'Formato de imagem não suportado. Envie uma imagem JPEG, PNG ou WebP.');
        }

        if (decodedMimeType !== detectedMimeType) {
            throw new InvalidImageError('CORRUPTED_IMAGE', 'O arquivo de imagem possui assinatura inconsistente.');
        }

        if (!metadata.width || !metadata.height || metadata.width <= 0 || metadata.height <= 0) {
            throw new InvalidImageError('CORRUPTED_IMAGE', 'Não foi possível determinar as dimensões da imagem.');
        }

        if (metadata.width * metadata.height > policy.maxInputPixels) {
            throw new InvalidImageError('IMAGE_TOO_LARGE', 'A imagem excede o limite de resolução permitido.');
        }

        let transformed = pipeline.rotate().resize({
            width: policy.maxWidth,
            height: policy.maxHeight,
            fit: 'inside',
            withoutEnlargement: true,
        });

        switch (policy.outputMimeType) {
            case 'image/webp':
                transformed = transformed.webp({ quality: policy.quality });
                break;
            case 'image/jpeg':
                transformed = transformed.jpeg({ quality: policy.quality });
                break;
            case 'image/png':
                transformed = transformed.png({ compressionLevel: 9 });
                break;
            default: {
                const exhaustiveCheck: never = policy.outputMimeType;
                throw new Error(`Formato de saída de imagem não suportado: ${String(exhaustiveCheck)}`);
            }
        }

        const { data, info } = await transformed.toBuffer({ resolveWithObject: true });

        return {
            buffer: data,
            mimeType: policy.outputMimeType,
            extension: policy.outputExtension,
            sizeBytes: data.byteLength,
            width: info.width,
            height: info.height,
        };
    } catch (error) {
        if (error instanceof InvalidImageError) {
            throw error;
        }

        const classifiedError = classifySharpError(error);
        if (classifiedError) {
            throw classifiedError;
        }

        throw error;
    }
}
