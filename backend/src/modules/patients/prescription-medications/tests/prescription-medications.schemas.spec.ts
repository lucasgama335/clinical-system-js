import { describe, expect, it } from 'vitest';
import {
    prescriptionMedicationsListQuerySchema,
    savePrescriptionMedicationSchema,
    updatePrescriptionMedicationSchema,
} from '../prescription-medications.schemas';

describe('[UNIT TEST]: Medicamentos salvos de receituário - schemas', () => {
    it('normaliza campos obrigatórios e opcionais vazios no salvamento', () => {
        const parsed = savePrescriptionMedicationSchema.parse({
            medication: '  Dipirona sódica  ',
            dosage: ' 500 mg ',
            route: '',
            frequency: ' 1 cp de 6/6h ',
            duration: ' 5 dias ',
            quantity: '',
            instructions: '   ',
        });
        expect(parsed).toEqual({
            medication: 'Dipirona sódica',
            dosage: '500 mg',
            route: null,
            frequency: '1 cp de 6/6h',
            duration: '5 dias',
            quantity: null,
            instructions: null,
        });
    });

    it('rejeita campos obrigatórios ausentes, desconhecidos e longos demais', () => {
        expect(
            savePrescriptionMedicationSchema.safeParse({
                medication: 'A',
                dosage: '500 mg',
                frequency: '1 cp',
                duration: '5 dias',
            }).success,
        ).toBe(false);
        expect(
            savePrescriptionMedicationSchema.safeParse({
                medication: 'Dipirona',
                dosage: '500 mg',
                frequency: '1 cp',
                duration: '5 dias',
                extra: true,
            }).success,
        ).toBe(false);
        expect(
            savePrescriptionMedicationSchema.safeParse({
                medication: 'Dipirona',
                dosage: '500 mg',
                frequency: '1 cp',
                duration: '5 dias',
                instructions: 'a'.repeat(501),
            }).success,
        ).toBe(false);
    });

    it('valida atualização parcial, limpeza de opcionais e expectedUpdatedAt', () => {
        const parsed = updatePrescriptionMedicationSchema.parse({
            dosage: ' 1 g ',
            route: '',
            expectedUpdatedAt: '2026-12-29T12:00:00.000Z',
        });
        expect(parsed).toEqual({
            dosage: '1 g',
            route: null,
            expectedUpdatedAt: '2026-12-29T12:00:00.000Z',
        });

        expect(updatePrescriptionMedicationSchema.safeParse({}).success).toBe(false);
        expect(
            updatePrescriptionMedicationSchema.safeParse({ expectedUpdatedAt: '2026-12-29T12:00:00.000Z' })
                .success,
        ).toBe(false);
        expect(updatePrescriptionMedicationSchema.safeParse({ extra: 'x' }).success).toBe(false);
        expect(
            updatePrescriptionMedicationSchema.safeParse({ expectedUpdatedAt: 'data-invalida' }).success,
        ).toBe(false);
    });

    it('aplica defaults e valida paginação/busca', () => {
        expect(prescriptionMedicationsListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
        expect(prescriptionMedicationsListQuerySchema.parse({ search: '  dipirona  ' })).toEqual({
            page: 1,
            limit: 20,
            search: 'dipirona',
        });
        expect(prescriptionMedicationsListQuerySchema.parse({ search: '   ' })).toEqual({
            page: 1,
            limit: 20,
            search: undefined,
        });
        expect(() => prescriptionMedicationsListQuerySchema.parse({ limit: 101 })).toThrow();
        expect(() => prescriptionMedicationsListQuerySchema.parse({ page: 0 })).toThrow();
    });
});
