import { describe, expect, it } from 'vitest';
import {
    patientDocumentFormSchema,
    prescriptionMedicationResponseSchema,
    prescriptionMedicationsListResponseSchema,
} from '../patientDocumentsSchemas';

const savedMedication = {
    id: 'med-1',
    medication: 'Dipirona sódica',
    dosage: '500 mg',
    route: 'Via oral',
    frequency: '1 cp de 6/6h',
    duration: '5 dias',
    quantity: null,
    instructions: null,
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
};

describe('[UNIT TEST]: schemas de documentos e medicamentos salvos', () => {
    it('valida listagem e resposta de criação/atualização de medicamento salvo', () => {
        const list = prescriptionMedicationsListResponseSchema.parse({
            medications: [savedMedication],
            meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        });
        expect(list.medications[0]?.route).toBe('Via oral');

        const single = prescriptionMedicationResponseSchema.parse({
            medication: savedMedication,
        });
        expect(single.medication.instructions).toBeNull();
    });

    it('mantém a validação do item de receituário usada ao salvar medicamento', () => {
        const parsed = patientDocumentFormSchema.safeParse({
            type: 'prescription',
            title: '',
            issuedAtLocal: '2026-12-29T10:00',
            departmentId: '',
            prescriptionKind: 'simple',
            items: [
                {
                    medication: 'Dipirona sódica',
                    dosage: '500 mg',
                    route: 'Via oral',
                    frequency: '1 cp de 6/6h',
                    duration: '5 dias',
                    quantity: '',
                    instructions: '',
                },
            ],
            generalInstructions: '',
        });
        expect(parsed.success).toBe(true);
    });
});
