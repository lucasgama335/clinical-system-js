import { describe, expect, it } from 'vitest';
import type { ApiClinicalAllergyItem } from '../../types';
import {
    ALCOHOL_USE_LABELS,
    ALLERGY_SEVERITY_LABELS,
    BLOOD_TYPE_LABELS,
    CONDITION_STATUS_LABELS,
    sortAllergiesBySeverity,
} from '../clinicalProfile';

function makeAllergy(
    substance: string,
    severity: 'mild' | 'moderate' | 'severe',
): ApiClinicalAllergyItem {
    return { substance, category: 'other', reaction: null, severity };
}

describe('[UNIT TEST]: perfil clínico do paciente', () => {
    it('ordena alergias priorizando as graves', () => {
        const input = [
            makeAllergy('leve', 'mild'),
            makeAllergy('grave', 'severe'),
            makeAllergy('moderada', 'moderate'),
            makeAllergy('grave-2', 'severe'),
        ];

        const sorted = sortAllergiesBySeverity(input);

        expect(sorted.map((allergy) => allergy.substance)).toEqual([
            'grave',
            'grave-2',
            'moderada',
            'leve',
        ]);
        expect(input.map((allergy) => allergy.substance)).toEqual([
            'leve',
            'grave',
            'moderada',
            'grave-2',
        ]);
    });

    it('mantém a lista vazia', () => {
        expect(sortAllergiesBySeverity([])).toEqual([]);
    });

    it('expõe dicionários de rótulos clínicos', () => {
        expect(BLOOD_TYPE_LABELS.unknown).toBe('Não sabe informar');
        expect(ALLERGY_SEVERITY_LABELS.severe).toBe('Grave');
        expect(CONDITION_STATUS_LABELS.controlled).toBe('Controlada');
        expect(ALCOHOL_USE_LABELS.regular).toBe('Uso regular');
    });
});
