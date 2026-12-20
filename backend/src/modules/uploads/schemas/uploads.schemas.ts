import { idParamSchema } from '@/common/schemas/common.schemas';
import { uploadPurpose } from '@/database/schemas/uploads.schema';
import { z } from 'zod';
import { getUploadPolicy, isMimeTypeAllowed, UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH } from '../policies/uploads.policies';

const UPLOAD_MIME_TYPE_MAX_LENGTH = 100;
const BYTES_PER_MIB = 1024 * 1024;

function formatMaxSizeLabel(sizeBytes: number): string {
    if (sizeBytes % BYTES_PER_MIB === 0) {
        return `${sizeBytes / BYTES_PER_MIB} MB`;
    }

    return `${sizeBytes} bytes`;
}

export const uploadIdParamsSchema = idParamSchema;

export const initUploadBodySchema = z
    .object({
        purpose: z.enum(uploadPurpose.enumValues, {
            message: 'Finalidade de upload inválida.',
        }),
        originalFilename: z
            .string({ error: 'O nome do arquivo é obrigatório.' })
            .trim()
            .min(1, 'O nome do arquivo não pode estar vazio.')
            .max(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH, `O nome do arquivo deve ter no máximo ${UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH} caracteres.`)
            .refine((value) => !value.includes('\0'), 'O nome do arquivo contém caracteres inválidos.'),
        mimeType: z
            .string({ error: 'O tipo MIME é obrigatório.' })
            .trim()
            .toLowerCase()
            .min(1, 'O tipo MIME não pode estar vazio.')
            .max(UPLOAD_MIME_TYPE_MAX_LENGTH, `O tipo MIME deve ter no máximo ${UPLOAD_MIME_TYPE_MAX_LENGTH} caracteres.`),
        sizeBytes: z
            .number({ message: 'O tamanho do arquivo deve ser um número.' })
            .int('O tamanho do arquivo deve ser um número inteiro.')
            .positive('O tamanho do arquivo deve ser maior que zero.'),
    })
    .strict()
    .superRefine((data, ctx) => {
        const policy = getUploadPolicy(data.purpose);

        if (!isMimeTypeAllowed(policy, data.mimeType)) {
            ctx.addIssue({
                code: 'custom',
                path: ['mimeType'],
                message: `Tipo de arquivo não permitido para esta finalidade. Tipos aceitos: ${policy.allowedMimeTypes.join(', ')}.`,
            });
        }

        if (data.sizeBytes > policy.maxSizeBytes) {
            ctx.addIssue({
                code: 'custom',
                path: ['sizeBytes'],
                message: `O arquivo excede o tamanho máximo permitido de ${formatMaxSizeLabel(policy.maxSizeBytes)}.`,
            });
        }
    });

export const uploadContentTypeHeaderSchema = z
    .string({ error: 'O cabeçalho Content-Type é obrigatório.' })
    .trim()
    .min(1, 'O cabeçalho Content-Type é obrigatório.')
    .transform((value) => {
        const [mediaType = ''] = value.split(';');
        return mediaType.trim().toLowerCase();
    })
    .refine((value) => value.length > 0 && value.length <= UPLOAD_MIME_TYPE_MAX_LENGTH, 'O cabeçalho Content-Type é inválido.');

export const completeUploadBodySchema = z.object({}).strict().optional();

export type UploadIdParams = z.infer<typeof uploadIdParamsSchema>;
export type InitUploadBody = z.infer<typeof initUploadBodySchema>;
export type CompleteUploadBody = z.infer<typeof completeUploadBodySchema>;
