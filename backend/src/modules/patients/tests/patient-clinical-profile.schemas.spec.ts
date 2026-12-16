import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    PATIENT_ALCOHOL_USE_VALUES,
    PATIENT_BLOOD_TYPE_VALUES,
    PATIENT_PHYSICAL_ACTIVITY_VALUES,
    PATIENT_SMOKING_STATUS_VALUES,
    upsertPatientClinicalProfileSchema,
} from '../clinical-profile/patient-clinical-profile.schemas';

describe('[UNIT TEST]: Perfil Clínico Fixo - Schemas', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve aplicar defaults seguros, preservar expectedUpdatedAt null (sem coagir para 1970) e converter strings vazias em null', () => {
        const parsed = upsertPatientClinicalProfileSchema.parse({
            expectedUpdatedAt: null,
            bloodType: '   ',
            hasKnownAllergies: null,
            clinicalAlerts: '   ',
            familyHistory: '',
            smokingStatus: '',
            alcoholUse: '   ',
            physicalActivity: '',
            generalClinicalNotes: '',
        });

        expect(parsed).toEqual({
            expectedUpdatedAt: null,
            bloodType: null,
            hasKnownAllergies: null,
            allergies: [],
            clinicalAlerts: null,
            chronicConditions: [],
            continuousMedications: [],
            pastSurgeries: [],
            familyHistory: null,
            smokingStatus: null,
            alcoholUse: null,
            physicalActivity: null,
            generalClinicalNotes: null,
        });
    });

    it('SEGURANÇA (anti-Lost Update): deve exigir expectedUpdatedAt obrigatório e rejeitar ausência, string vazia, booleanos, números ou data inválida', () => {
        expect(upsertPatientClinicalProfileSchema.safeParse({ bloodType: 'O+' }).success).toBe(false);
        expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: '' }).success).toBe(false);
        expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: 'data-invalida' }).success).toBe(false);
        expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: true }).success).toBe(false);
        expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: 1700000000000 }).success).toBe(false);
    });

    it('deve aceitar payload clínico completo, aparar espaços e normalizar anos e expectedUpdatedAt', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

        const parsed = upsertPatientClinicalProfileSchema.parse({
            expectedUpdatedAt: '2026-12-15T14:00:00.000Z',
            bloodType: 'O-',
            hasKnownAllergies: true,
            allergies: [
                {
                    substance: '  Penicilina  ',
                    category: 'medication',
                    reaction: '  Anafilaxia  ',
                    severity: 'severe',
                },
                {
                    substance: 'Látex',
                    category: 'latex',
                    reaction: '   ',
                    severity: 'mild',
                },
            ],
            clinicalAlerts: '  Portador de marcapasso definitivo  ',
            chronicConditions: [
                {
                    name: '  Hipertensão Arterial  ',
                    diagnosedYear: '2018',
                    status: 'controlled',
                    notes: '',
                },
            ],
            continuousMedications: [
                {
                    name: '  Losartana  ',
                    dosage: ' 50 mg ',
                    frequency: ' 1x/dia ',
                    notes: '   ',
                },
            ],
            pastSurgeries: [
                {
                    procedure: '  Apendicectomia  ',
                    year: '',
                    notes: ' Sem intercorrências ',
                },
            ],
            familyHistory: '  Pai com IAM aos 58 anos  ',
            smokingStatus: 'former',
            alcoholUse: 'occasional',
            physicalActivity: 'moderate',
            generalClinicalNotes: '  Boa adesão terapêutica  ',
        });

        expect(parsed.expectedUpdatedAt).toBeInstanceOf(Date);
        expect(parsed.bloodType).toBe('O-');
        expect(parsed.allergies).toEqual([
            {
                substance: 'Penicilina',
                category: 'medication',
                reaction: 'Anafilaxia',
                severity: 'severe',
            },
            {
                substance: 'Látex',
                category: 'latex',
                reaction: null,
                severity: 'mild',
            },
        ]);
        expect(parsed.chronicConditions).toEqual([
            {
                name: 'Hipertensão Arterial',
                diagnosedYear: 2018,
                status: 'controlled',
                notes: null,
            },
        ]);
        expect(parsed.continuousMedications).toEqual([
            {
                name: 'Losartana',
                dosage: '50 mg',
                frequency: '1x/dia',
                notes: null,
            },
        ]);
        expect(parsed.pastSurgeries).toEqual([
            {
                procedure: 'Apendicectomia',
                year: null,
                notes: 'Sem intercorrências',
            },
        ]);
        expect(parsed.clinicalAlerts).toBe('Portador de marcapasso definitivo');
        expect(parsed.familyHistory).toBe('Pai com IAM aos 58 anos');
        expect(parsed.generalClinicalNotes).toBe('Boa adesão terapêutica');
    });

    it('deve aceitar todos os valores válidos dos enums clínicos', () => {
        for (const bloodType of PATIENT_BLOOD_TYPE_VALUES) {
            expect(
                upsertPatientClinicalProfileSchema.safeParse({
                    expectedUpdatedAt: null,
                    bloodType,
                }).success,
            ).toBe(true);
        }

        for (const smokingStatus of PATIENT_SMOKING_STATUS_VALUES) {
            expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: null, smokingStatus }).success).toBe(true);
        }

        for (const alcoholUse of PATIENT_ALCOHOL_USE_VALUES) {
            expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: null, alcoholUse }).success).toBe(true);
        }

        for (const physicalActivity of PATIENT_PHYSICAL_ACTIVITY_VALUES) {
            expect(upsertPatientClinicalProfileSchema.safeParse({ expectedUpdatedAt: null, physicalActivity }).success).toBe(true);
        }
    });

    it('REGRA DE DOMÍNIO (alergias em 3 estados): deve rejeitar combinações incoerentes entre hasKnownAllergies e allergies', () => {
        const sampleAllergy = {
            substance: 'Dipirona',
            category: 'medication' as const,
            reaction: 'Urticária',
            severity: 'moderate' as const,
        };

        const trueWithoutItems = upsertPatientClinicalProfileSchema.safeParse({
            expectedUpdatedAt: null,
            hasKnownAllergies: true,
            allergies: [],
        });
        expect(trueWithoutItems.success).toBe(false);
        if (!trueWithoutItems.success) {
            expect(trueWithoutItems.error.issues[0].path).toEqual(['allergies']);
        }

        const falseWithItems = upsertPatientClinicalProfileSchema.safeParse({
            expectedUpdatedAt: null,
            hasKnownAllergies: false,
            allergies: [sampleAllergy],
        });
        expect(falseWithItems.success).toBe(false);
        if (!falseWithItems.success) {
            expect(falseWithItems.error.issues[0].path).toEqual(['allergies']);
        }

        const nullWithItems = upsertPatientClinicalProfileSchema.safeParse({
            expectedUpdatedAt: null,
            hasKnownAllergies: null,
            allergies: [sampleAllergy],
        });
        expect(nullWithItems.success).toBe(false);
        if (!nullWithItems.success) {
            expect(nullWithItems.error.issues[0].path).toEqual(['hasKnownAllergies']);
        }
    });

    it('deve rejeitar anos anteriores a 1900, anos futuros, valores decimais e limites de arrays excedidos', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                chronicConditions: [{ name: 'Asma', diagnosedYear: 1899 }],
            }).success,
        ).toBe(false);

        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                chronicConditions: [{ name: 'Asma', diagnosedYear: 2027 }],
            }).success,
        ).toBe(false);

        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                pastSurgeries: [{ procedure: 'Cesárea', year: 2020.5 }],
            }).success,
        ).toBe(false);

        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                chronicConditions: [{ name: 'Asma', diagnosedYear: 1900 }],
                pastSurgeries: [{ procedure: 'Cesárea', year: 2026 }],
            }).success,
        ).toBe(true);

        const tooManyAllergies = Array.from({ length: 51 }, (_, idx) => ({
            substance: `Substância ${idx}`,
            category: 'other' as const,
            severity: 'mild' as const,
        }));
        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                hasKnownAllergies: true,
                allergies: tooManyAllergies,
            }).success,
        ).toBe(false);

        const tooManyMeds = Array.from({ length: 61 }, (_, idx) => ({
            name: `Medicamento ${idx}`,
        }));
        expect(
            upsertPatientClinicalProfileSchema.safeParse({
                expectedUpdatedAt: null,
                continuousMedications: tooManyMeds,
            }).success,
        ).toBe(false);
    });
});
