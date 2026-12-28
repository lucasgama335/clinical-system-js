import { describe, expect, it } from 'vitest';
import {
    CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS,
    CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS,
    improveClinicalEvolutionTextSchema,
} from '../clinical-evolutions/clinical-evolution-text-improvement.schemas';

describe('[UNIT TEST]: Melhoria de texto de evolução clínica - Schemas', () => {
    it.each(CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS)(
        'aceita o campo %s e remove espaços extras das extremidades do texto',
        (field) => {
            const parsed = improveClinicalEvolutionTextSchema.parse({
                field,
                text: '  Paciente relata dor há três dias.  ',
            });

            expect(parsed).toEqual({
                field,
                text: 'Paciente relata dor há três dias.',
            });
        },
    );

    it('aceita o limite máximo exato de cada campo', () => {
        for (const field of CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS) {
            const limit = CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS[field];
            const parsed = improveClinicalEvolutionTextSchema.safeParse({
                field,
                text: 'a'.repeat(limit),
            });
            expect(parsed.success).toBe(true);
        }
    });

    it.each([
        { field: 'subjective', text: '' },
        { field: 'subjective', text: '   ' },
        { field: 'invalid', text: 'texto' },
        { field: 'subjective', text: 'a'.repeat(5001) },
        { field: 'chiefComplaint', text: 'a'.repeat(201) },
    ])('rejeita entrada inválida (%o)', (input) => {
        expect(improveClinicalEvolutionTextSchema.safeParse(input).success).toBe(false);
    });

    it('retorna mensagens específicas para campo inválido, texto vazio e queixa principal longa', () => {
        const invalidField = improveClinicalEvolutionTextSchema.safeParse({
            field: 'unknown',
            text: 'texto',
        });
        expect(invalidField.success).toBe(false);
        if (!invalidField.success) {
            expect(invalidField.error.issues[0]?.message).toContain('Campo inválido');
        }

        const emptyText = improveClinicalEvolutionTextSchema.safeParse({
            field: 'subjective',
            text: '   ',
        });
        expect(emptyText.success).toBe(false);
        if (!emptyText.success) {
            expect(emptyText.error.issues[0]?.message).toBe(
                'Informe o texto do campo para melhorar com IA.',
            );
        }

        const longChiefComplaint = improveClinicalEvolutionTextSchema.safeParse({
            field: 'chiefComplaint',
            text: 'a'.repeat(201),
        });
        expect(longChiefComplaint.success).toBe(false);
        if (!longChiefComplaint.success) {
            expect(longChiefComplaint.error.issues[0]?.message).toBe(
                'A queixa principal deve ter no máximo 200 caracteres.',
            );
        }
    });
});
