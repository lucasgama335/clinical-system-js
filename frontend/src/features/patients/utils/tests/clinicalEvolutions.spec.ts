import { describe, expect, it } from 'vitest';
import type { ApiPatientVitalSigns } from '../../types';
import {
    calculateBmi,
    CONSULTATION_TYPE_LABELS,
    formatVitalSignsSummary,
    fromDateTimeLocalInputValue,
    toDateTimeLocalInputValue,
    VISIBILITY_SCOPE_LABELS,
} from '../clinicalEvolutions';

function makeVitalSigns(overrides: Partial<ApiPatientVitalSigns> = {}): ApiPatientVitalSigns {
    return {
        systolicBp: null,
        diastolicBp: null,
        heartRate: null,
        respiratoryRate: null,
        temperatureCelsius: null,
        oxygenSaturation: null,
        capillaryGlucoseMgDl: null,
        weightKg: null,
        heightCm: null,
        ...overrides,
    };
}

describe('[UNIT TEST]: evoluções clínicas', () => {
    it('calcula e classifica o IMC', () => {
        expect(calculateBmi(70, 175)).toEqual({
            value: 22.9,
            formatted: '22,9',
            classification: 'Peso adequado',
        });
        expect(calculateBmi(50, 180)?.classification).toBe('Abaixo do peso');
        expect(calculateBmi(90, 180)?.classification).toBe('Sobrepeso');
        expect(calculateBmi(100, 180)?.classification).toBe('Obesidade grau I');
        expect(calculateBmi(120, 180)?.classification).toBe('Obesidade grau II');
        expect(calculateBmi(140, 180)?.classification).toBe('Obesidade grau III');
        expect(calculateBmi(60, 180)?.classification).toBe('Peso adequado');
    });

    it('retorna nulo para IMC inválido', () => {
        expect(calculateBmi(null, 175)).toBeNull();
        expect(calculateBmi(70, undefined)).toBeNull();
        expect(calculateBmi(0, 175)).toBeNull();
        expect(calculateBmi(70, -10)).toBeNull();
    });

    it('retorna lista vazia sem sinais vitais', () => {
        expect(formatVitalSignsSummary(null)).toEqual([]);
        expect(formatVitalSignsSummary(undefined)).toEqual([]);
        expect(formatVitalSignsSummary(makeVitalSigns())).toEqual([]);
    });

    it('formata sinais vitais alterados', () => {
        const items = formatVitalSignsSummary(
            makeVitalSigns({
                systolicBp: 150,
                diastolicBp: 95,
                heartRate: 110,
                respiratoryRate: 22,
                temperatureCelsius: 38,
                oxygenSaturation: 92,
                capillaryGlucoseMgDl: 60,
                weightKg: 70.5,
                heightCm: 175,
            }),
        );

        const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
        expect(byKey.bp).toMatchObject({ value: '150/95 mmHg', abnormal: true });
        expect(byKey.hr).toMatchObject({ value: '110 bpm', abnormal: true });
        expect(byKey.rr).toMatchObject({ value: '22 irpm', abnormal: true });
        expect(byKey.temp).toMatchObject({ value: '38,0 °C', abnormal: true });
        expect(byKey.spo2).toMatchObject({ value: '92%', abnormal: true });
        expect(byKey.hgt).toMatchObject({ value: '60 mg/dL', abnormal: true });
        expect(byKey.weight).toMatchObject({ value: '70,5 kg', abnormal: false });
        expect(byKey.height).toMatchObject({ value: '175 cm', abnormal: false });
        expect(byKey.bmi).toMatchObject({
            value: '23,0 (Peso adequado)',
            abnormal: false,
        });
    });

    it('formata sinais vitais dentro da normalidade', () => {
        const items = formatVitalSignsSummary(
            makeVitalSigns({
                systolicBp: 120,
                diastolicBp: 80,
                heartRate: 70,
                respiratoryRate: 16,
                temperatureCelsius: 36.5,
                oxygenSaturation: 98,
                capillaryGlucoseMgDl: 100,
            }),
        );

        expect(items).toHaveLength(6);
        expect(items.every((item) => item.abnormal === false)).toBe(true);
    });

    it('trata valores parciais e limiares baixos', () => {
        const items = formatVitalSignsSummary(
            makeVitalSigns({
                systolicBp: null,
                diastolicBp: 80,
                heartRate: 45,
                temperatureCelsius: 35,
                oxygenSaturation: 94,
                capillaryGlucoseMgDl: 210,
                weightKg: 50,
                heightCm: 180,
            }),
        );
        const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
        expect(byKey.bp).toMatchObject({ value: '—/80 mmHg', abnormal: false });
        expect(byKey.hr?.abnormal).toBe(true);
        expect(byKey.temp?.abnormal).toBe(true);
        expect(byKey.spo2?.abnormal).toBe(true);
        expect(byKey.hgt?.abnormal).toBe(true);
        expect(byKey.bmi?.abnormal).toBe(true);
    });

    it('converte datas para e de datetime-local', () => {
        const local = toDateTimeLocalInputValue(new Date(2024, 2, 5, 9, 7));
        expect(local).toBe('2024-03-05T09:07');
        expect(toDateTimeLocalInputValue('invalida')).toBe('');

        const iso = fromDateTimeLocalInputValue('2024-03-05T09:07');
        expect(iso).toBe(new Date(2024, 2, 5, 9, 7).toISOString());
        expect(fromDateTimeLocalInputValue('')).toBeUndefined();
        expect(fromDateTimeLocalInputValue('invalida')).toBeUndefined();
    });

    it('expõe rótulos de consulta e visibilidade', () => {
        expect(CONSULTATION_TYPE_LABELS.authorized_follow_up).toBe('Retorno Autorizado');
        expect(VISIBILITY_SCOPE_LABELS.all.label).toBe('Todas as evoluções da clínica');
    });
});
