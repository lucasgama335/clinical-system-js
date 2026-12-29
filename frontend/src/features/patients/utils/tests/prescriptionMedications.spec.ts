import { describe, expect, it } from 'vitest';
import {
    buildSavedMedicationKey,
    savedMedicationToFormItem,
    toSavedMedicationPayload,
} from '../prescriptionMedications';

describe('[UNIT TEST]: utilitários de medicamentos salvos', () => {
    it('converte item do formulário em payload com trim e opcionais nulos', () => {
        expect(
            toSavedMedicationPayload({
                medication: '  Dipirona sódica ',
                dosage: ' 500 mg ',
                route: '',
                frequency: ' 1 cp de 6/6h ',
                duration: ' 5 dias ',
                quantity: '   ',
                instructions: ' Após as refeições ',
            }),
        ).toEqual({
            medication: 'Dipirona sódica',
            dosage: '500 mg',
            route: null,
            frequency: '1 cp de 6/6h',
            duration: '5 dias',
            quantity: null,
            instructions: 'Após as refeições',
        });
    });

    it('converte medicamento salvo em item editável do formulário', () => {
        expect(
            savedMedicationToFormItem({
                id: 'med-1',
                medication: 'Dipirona sódica',
                dosage: '500 mg',
                route: null,
                frequency: '1 cp de 6/6h',
                duration: '5 dias',
                quantity: null,
                instructions: null,
                createdAt: '2026-12-29T10:00:00.000Z',
                updatedAt: '2026-12-29T10:00:00.000Z',
            }),
        ).toEqual({
            medication: 'Dipirona sódica',
            dosage: '500 mg',
            route: '',
            frequency: '1 cp de 6/6h',
            duration: '5 dias',
            quantity: '',
            instructions: '',
        });
    });

    it('gera chave de duplicidade normalizando caixa e espaços das pontas', () => {
        expect(buildSavedMedicationKey(' Dipirona SÓDICA ', ' 500 MG')).toBe(
            buildSavedMedicationKey('dipirona sódica', '500 mg'),
        );
        expect(buildSavedMedicationKey('Dipirona', '500 mg')).not.toBe(
            buildSavedMedicationKey('Dipirona', '1 g'),
        );
    });
});
