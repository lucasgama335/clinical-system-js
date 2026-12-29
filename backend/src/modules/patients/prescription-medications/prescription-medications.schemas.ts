import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { z } from 'zod';
import { prescriptionItemSchema } from '../documents/patient-documents.schemas';

export const prescriptionMedicationsListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: z
        .string()
        .trim()
        .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
        .transform((val) => (val === '' ? undefined : val))
        .optional(),
});

export const savePrescriptionMedicationSchema = prescriptionItemSchema.strict();

export const updatePrescriptionMedicationSchema = z
    .object({
        medication: prescriptionItemSchema.shape.medication.optional(),
        dosage: prescriptionItemSchema.shape.dosage.optional(),
        route: prescriptionItemSchema.shape.route.optional(),
        frequency: prescriptionItemSchema.shape.frequency.optional(),
        duration: prescriptionItemSchema.shape.duration.optional(),
        quantity: prescriptionItemSchema.shape.quantity.optional(),
        instructions: prescriptionItemSchema.shape.instructions.optional(),
        expectedUpdatedAt: z.iso
            .datetime({ offset: true, message: 'expectedUpdatedAt deve ser uma data ISO 8601 válida.' })
            .optional(),
    })
    .strict()
    .refine(
        (data) =>
            data.medication !== undefined ||
            data.dosage !== undefined ||
            data.route !== undefined ||
            data.frequency !== undefined ||
            data.duration !== undefined ||
            data.quantity !== undefined ||
            data.instructions !== undefined,
        { message: 'Informe ao menos um campo para atualização.' },
    );

export type PrescriptionMedicationsListQuery = z.infer<typeof prescriptionMedicationsListQuerySchema>;
export type SavePrescriptionMedicationDTO = z.infer<typeof savePrescriptionMedicationSchema>;
export type UpdatePrescriptionMedicationDTO = z.infer<typeof updatePrescriptionMedicationSchema>;
