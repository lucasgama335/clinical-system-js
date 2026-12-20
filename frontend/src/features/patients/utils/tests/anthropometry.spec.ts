import { describe, expect, it } from 'vitest';
import {
    calculateBmi,
    calculateBmrMifflin,
    calculateBodyComposition,
    calculateWaistHeightRatio,
    calculateWaistHipRatio,
    computeAssessmentMetrics,
    createEmptyMeasurements,
    getRequiredSkinfoldKeys,
    SKINFOLD_PROTOCOL_LABELS,
} from '../anthropometry';

describe('[UNIT TEST]: antropometria', () => {
    it('define as dobras obrigatórias por protocolo e sexo', () => {
        expect(getRequiredSkinfoldKeys('none', 'male')).toEqual([]);
        expect(getRequiredSkinfoldKeys('pollock_7', 'female')).toEqual([
            'tricepsMm',
            'subscapularMm',
            'chestMm',
            'midaxillaryMm',
            'suprailiacMm',
            'abdominalMm',
            'thighMm',
        ]);
        expect(getRequiredSkinfoldKeys('pollock_3', 'male')).toEqual([
            'chestMm',
            'abdominalMm',
            'thighMm',
        ]);
        expect(getRequiredSkinfoldKeys('pollock_3', 'female')).toEqual([
            'tricepsMm',
            'suprailiacMm',
            'thighMm',
        ]);
        expect(getRequiredSkinfoldKeys('pollock_3', 'intersex')).toEqual([
            'tricepsMm',
            'suprailiacMm',
            'thighMm',
        ]);
        expect(SKINFOLD_PROTOCOL_LABELS.pollock_3).toContain('3 dobras');
    });

    it('cria medições vazias com todos os campos nulos', () => {
        const measurements = createEmptyMeasurements();
        expect(measurements.weightKg).toBeNull();
        expect(measurements.heightCm).toBeNull();
        expect(measurements.skinfolds.protocol).toBe('none');
        expect(Object.keys(measurements.circumferences)).toHaveLength(15);
        expect(Object.keys(measurements.skinfolds)).toHaveLength(8);
        expect(measurements.bioimpedance).toEqual({
            bodyFatPercent: null,
            muscleMassKg: null,
            bodyWaterPercent: null,
            visceralFatLevel: null,
        });
    });

    it('calcula IMC e faixa de peso ideal', () => {
        const bmi = calculateBmi(70, 175);
        expect(bmi).toEqual({
            value: 22.9,
            classification: 'Peso adequado (Eutrofia)',
            tone: 'good',
            idealWeightMinKg: 56.7,
            idealWeightMaxKg: 76.3,
        });
    });

    it('classifica o IMC em todas as faixas', () => {
        expect(calculateBmi(50, 180)).toMatchObject({
            value: 15.4,
            classification: 'Abaixo do peso',
            tone: 'warn',
        });
        expect(calculateBmi(90, 180)).toMatchObject({
            classification: 'Sobrepeso',
            tone: 'warn',
        });
        expect(calculateBmi(100, 180)).toMatchObject({
            classification: 'Obesidade Grau I',
            tone: 'alert',
        });
        expect(calculateBmi(120, 180)).toMatchObject({
            classification: 'Obesidade Grau II',
            tone: 'alert',
        });
        expect(calculateBmi(140, 180)).toMatchObject({
            classification: 'Obesidade Grau III',
            tone: 'alert',
        });
    });

    it('retorna nulo para IMC com entradas inválidas', () => {
        expect(calculateBmi(null, 175)).toBeNull();
        expect(calculateBmi(70, null)).toBeNull();
        expect(calculateBmi(0, 175)).toBeNull();
        expect(calculateBmi(70, -1)).toBeNull();
    });

    it('calcula a relação cintura-quadril com limiares por sexo', () => {
        expect(calculateWaistHipRatio(90, 100, 'male')).toMatchObject({
            value: 0.9,
            classification: 'Risco metabólico moderado',
            tone: 'warn',
        });
        expect(calculateWaistHipRatio(100, 100, 'male')).toMatchObject({
            value: 1,
            classification: 'Risco metabólico alto',
            tone: 'alert',
        });
        expect(calculateWaistHipRatio(80, 100, 'male')).toMatchObject({
            classification: 'Risco metabólico baixo',
            tone: 'good',
        });
        expect(calculateWaistHipRatio(80, 100, 'female')).toMatchObject({
            classification: 'Risco metabólico moderado',
            tone: 'warn',
        });
        expect(calculateWaistHipRatio(85, 100, 'female')).toMatchObject({
            classification: 'Risco metabólico alto',
            tone: 'alert',
        });
        expect(calculateWaistHipRatio(70, 100, 'female')).toMatchObject({
            classification: 'Risco metabólico baixo',
            tone: 'good',
        });
        expect(calculateWaistHipRatio(null, 100, 'male')).toBeNull();
        expect(calculateWaistHipRatio(90, 0, 'male')).toBeNull();
    });

    it('calcula a relação cintura-estatura', () => {
        expect(calculateWaistHeightRatio(90, 180)).toMatchObject({
            value: 0.5,
            classification: 'Atenção (acima de 0,50)',
            tone: 'warn',
        });
        expect(calculateWaistHeightRatio(110, 180)).toMatchObject({
            value: 0.61,
            classification: 'Risco cardiometabólico elevado',
            tone: 'alert',
        });
        expect(calculateWaistHeightRatio(80, 180)).toMatchObject({
            value: 0.44,
            classification: 'Dentro da faixa ideal (< 0,50)',
            tone: 'good',
        });
        expect(calculateWaistHeightRatio(null, 180)).toBeNull();
        expect(calculateWaistHeightRatio(80, null)).toBeNull();
    });

    it('calcula a taxa metabólica basal por Mifflin-St Jeor', () => {
        expect(calculateBmrMifflin(70, 175, 30, 'male')).toBe(1649);
        expect(calculateBmrMifflin(60, 165, 30, 'female')).toBe(1320);
        expect(calculateBmrMifflin(null, 175, 30, 'male')).toBeNull();
        expect(calculateBmrMifflin(70, 175, null, 'male')).toBeNull();
    });

    it('estima composição corporal por dobras de Pollock 3', () => {
        const measurements = createEmptyMeasurements();
        measurements.weightKg = 70;
        measurements.skinfolds = {
            ...measurements.skinfolds,
            protocol: 'pollock_3',
            chestMm: 10,
            abdominalMm: 20,
            thighMm: 15,
        };

        const result = calculateBodyComposition(measurements, 30, 'male');
        expect(result).toMatchObject({
            sourceLabel: 'Jackson & Pollock — 3 dobras',
            skinfoldSumMm: 45,
            bodyFatPercent: 13.6,
            fatMassKg: 9.5,
            leanMassKg: 60.5,
        });
        expect(result?.bodyDensity).toBeCloseTo(1.0677, 4);
    });

    it('usa bioimpedância como alternativa quando não há dobras completas', () => {
        const measurements = createEmptyMeasurements();
        measurements.weightKg = 80;
        measurements.bioimpedance.bodyFatPercent = 20;

        const result = calculateBodyComposition(measurements, 40, 'male');
        expect(result).toEqual({
            sourceLabel: 'Bioimpedância',
            bodyDensity: null,
            skinfoldSumMm: null,
            bodyFatPercent: 20,
            fatMassKg: 16,
            leanMassKg: 64,
        });
    });

    it('ignora protocolo de dobras incompleto e retorna nulo sem dados', () => {
        const measurements = createEmptyMeasurements();
        measurements.weightKg = 80;
        measurements.skinfolds.protocol = 'pollock_7';
        measurements.skinfolds.tricepsMm = 10;

        expect(calculateBodyComposition(measurements, 35, 'male')).toBeNull();
        expect(calculateBodyComposition(createEmptyMeasurements(), 35, 'female')).toBeNull();
    });

    it('integra as métricas da avaliação antropométrica', () => {
        const measurements = createEmptyMeasurements();
        measurements.weightKg = 70;
        measurements.heightCm = 175;
        measurements.circumferences.waistCm = 90;
        measurements.circumferences.hipCm = 100;
        measurements.skinfolds = {
            ...measurements.skinfolds,
            protocol: 'pollock_3',
            chestMm: 10,
            abdominalMm: 20,
            thighMm: 15,
        };

        const metrics = computeAssessmentMetrics(
            measurements,
            { birthDate: '1994-01-01', biologicalSex: 'male' },
            new Date(2024, 0, 1),
        );

        expect(metrics.ageYears).toBe(30);
        expect(metrics.bmi?.value).toBe(22.9);
        expect(metrics.whr?.value).toBe(0.9);
        expect(metrics.whtr?.value).toBe(0.51);
        expect(metrics.bmrKcal).toBe(1649);
        expect(metrics.bodyComposition?.bodyFatPercent).toBe(13.6);
    });
});
