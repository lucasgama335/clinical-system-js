import z from 'zod';
import { decodePatientTimelineCursor } from '../utils/patient-timeline-cursor';

export const PATIENT_TIMELINE_CATEGORY_VALUES = ['registration', 'appointment', 'clinical', 'document', 'financial'] as const;

export const patientTimelineListQuerySchema = z.object({
    limit: z.coerce
        .number()
        .int('O limite por página deve ser um número inteiro.')
        .min(1, 'O limite mínimo por página é 1.')
        .max(50, 'O limite máximo por página é 50.')
        .default(20),
    cursor: z
        .string()
        .trim()
        .min(1, 'Cursor de paginação inválido.')
        .max(512, 'Cursor de paginação inválido.')
        .refine((value) => decodePatientTimelineCursor(value) !== null, {
            message: 'Cursor de paginação inválido.',
        })
        .optional(),
    category: z
        .enum(PATIENT_TIMELINE_CATEGORY_VALUES, {
            message: 'Categoria inválida. Valores aceitos: registration, appointment, clinical, document, financial.',
        })
        .optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});

export type PatientTimelineListQuery = z.infer<typeof patientTimelineListQuerySchema>;
