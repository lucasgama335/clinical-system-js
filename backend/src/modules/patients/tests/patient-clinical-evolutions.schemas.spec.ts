import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    createPatientClinicalEvolutionSchema,
    patientClinicalEvolutionParamsSchema,
    patientClinicalEvolutionsListQuerySchema,
    patientEvolutionDiagnosesArraySchema,
    patientVitalSignsSchema,
    updatePatientClinicalEvolutionSchema,
} from '../clinical-evolutions/patient-clinical-evolutions.schemas';
import { decodePatientClinicalEvolutionCursor, encodePatientClinicalEvolutionCursor } from '../clinical-evolutions/patient-clinical-evolution-cursor';

const VALID_UUID_A = '123e4567-e89b-42d3-a456-426614174000';
const VALID_UUID_B = '123e4567-e89b-42d3-a456-426614174001';

function buildValidCreatePayload() {
    return {
        consultationType: 'consultation' as const,
        departmentId: VALID_UUID_A,
        occurredAt: '2026-12-16T10:00:00.000Z',
        chiefComplaint: 'Cefaleia pulsátil há 3 dias',
        subjective: 'Paciente refere cefaleia hemicraniana direita associada a fotofobia.',
        objective: 'BEG, corado, hidratado, sem rigidez de nuca, exame neurológico normal.',
        assessment: 'Cefaleia primária compatível com migrânea sem aura.',
        plan: 'Sumatriptana 50 mg se dor; orientações de sinais de alarme e retorno em 30 dias.',
        diagnoses: [
            { code: ' g43.0 ', description: 'Enxaqueca sem aura', isPrimary: true },
            { code: 'i10', description: 'Hipertensão essencial (primária)', isPrimary: false },
        ],
        vitalSigns: {
            systolicBp: 120,
            diastolicBp: 80,
            heartRate: 72,
            respiratoryRate: 16,
            temperatureCelsius: '36,5',
            oxygenSaturation: 98,
            weightKg: '72.5',
            heightCm: 175,
            capillaryGlucoseMgDl: 95,
        },
    };
}

describe('[UNIT TEST]: Módulo de Pacientes - Evoluções Clínicas (Schemas & Cursor)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    describe('Cursor encode/decode', () => {
        it('deve codificar e decodificar cursor preservando microssegundos em occurredAtRaw', () => {
            const rawTs = '2026-12-16 10:05:00.123456+00';
            const encoded = encodePatientClinicalEvolutionCursor({
                occurredAt: new Date('2026-12-16T10:05:00.123Z'),
                occurredAtRaw: rawTs,
                id: VALID_UUID_A,
            });
            const decoded = decodePatientClinicalEvolutionCursor(encoded);
            expect(decoded).toEqual({
                occurredAt: new Date(rawTs),
                occurredAtRaw: rawTs,
                id: VALID_UUID_A,
            });
        });

        it.each([
            '',
            'cursor-invalido',
            'a'.repeat(513),
            Buffer.from(JSON.stringify({ o: 'data-invalida', i: VALID_UUID_A })).toString('base64url'),
            Buffer.from(JSON.stringify({ o: '2026-12-16T10:00:00.000Z', i: 'nao-e-uuid' })).toString('base64url'),
        ])('deve retornar null para cursor malformado ou adulterado (%s)', (badCursor) => {
            expect(decodePatientClinicalEvolutionCursor(badCursor)).toBeNull();
        });
    });

    describe('createPatientClinicalEvolutionSchema', () => {
        it('deve validar payload SOAP completo, normalizar CID-10 em maiúsculas e converter strings numéricas de sinais vitais', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

            const parsed = createPatientClinicalEvolutionSchema.parse(buildValidCreatePayload());
            expect(parsed.consultationType).toBe('consultation');
            expect(parsed.departmentId).toBe(VALID_UUID_A);
            expect(parsed.occurredAt).toEqual(new Date('2026-12-16T10:00:00.000Z'));
            expect(parsed.diagnoses).toEqual([
                { code: 'G43.0', description: 'Enxaqueca sem aura', isPrimary: true },
                { code: 'I10', description: 'Hipertensão essencial (primária)', isPrimary: false },
            ]);
            expect(parsed.vitalSigns).toEqual({
                systolicBp: 120,
                diastolicBp: 80,
                heartRate: 72,
                respiratoryRate: 16,
                temperatureCelsius: 36.5,
                oxygenSaturation: 98,
                weightKg: 72.5,
                heightCm: 175,
                capillaryGlucoseMgDl: 95,
            });
        });

        it('deve aplicar defaults e converter strings vazias de campos opcionais em null', () => {
            const parsed = createPatientClinicalEvolutionSchema.parse({
                departmentId: '   ',
                chiefComplaint: '',
                subjective: 'Queixa principal relatada pelo paciente.',
                objective: '   ',
                assessment: 'Hipótese clínica inicial.',
                plan: 'Conduta terapêutica orientada.',
            });

            expect(parsed.consultationType).toBe('consultation');
            expect(parsed.departmentId).toBeNull();
            expect(parsed.chiefComplaint).toBeNull();
            expect(parsed.objective).toBeNull();
            expect(parsed.diagnoses).toEqual([]);
            expect(parsed.vitalSigns).toBeNull();
        });

        it('deve rejeitar data de atendimento futura acima da tolerância de 5 minutos', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

            const futureRes = createPatientClinicalEvolutionSchema.safeParse({
                ...buildValidCreatePayload(),
                occurredAt: '2026-12-16T12:10:00.000Z',
            });
            expect(futureRes.success).toBe(false);

            const withinSkewRes = createPatientClinicalEvolutionSchema.safeParse({
                ...buildValidCreatePayload(),
                occurredAt: '2026-12-16T12:03:00.000Z',
            });
            expect(withinSkewRes.success).toBe(true);
        });

        it('deve rejeitar campos SOAP obrigatórios ausentes ou menores que 3 caracteres', () => {
            const res = createPatientClinicalEvolutionSchema.safeParse({
                subjective: 'ok',
                assessment: 'ab',
                plan: '12',
            });
            expect(res.success).toBe(false);
            if (!res.success) {
                const paths = res.error.issues.map((i) => i.path.join('.'));
                expect(paths).toEqual(expect.arrayContaining(['subjective', 'assessment', 'plan']));
            }
        });
    });

    describe('patientEvolutionDiagnosesArraySchema', () => {
        it('deve rejeitar CID-10 duplicado, formato inválido ou mais de 1 diagnóstico principal', () => {
            expect(
                patientEvolutionDiagnosesArraySchema.safeParse([
                    { code: 'I10', description: 'Hipertensão', isPrimary: true },
                    { code: 'i10', description: 'Duplicado', isPrimary: false },
                ]).success,
            ).toBe(false);

            expect(
                patientEvolutionDiagnosesArraySchema.safeParse([
                    { code: 'I10', description: 'Hipertensão', isPrimary: true },
                    { code: 'E11.9', description: 'Diabetes tipo 2', isPrimary: true },
                ]).success,
            ).toBe(false);

            expect(patientEvolutionDiagnosesArraySchema.safeParse([{ code: 'INVALIDO', description: 'Teste', isPrimary: false }]).success).toBe(false);
        });
    });

    describe('patientVitalSignsSchema (validação estrita anti-coerção indevida)', () => {
        it('SEGURANÇA / INTEGRIDADE: deve rejeitar booleanos, arrays e objetos em campos numéricos (ex.: weightKg: true)', () => {
            expect(patientVitalSignsSchema.safeParse({ weightKg: true }).success).toBe(false);
            expect(patientVitalSignsSchema.safeParse({ weightKg: false }).success).toBe(false);
            expect(patientVitalSignsSchema.safeParse({ weightKg: [70] }).success).toBe(false);
            expect(patientVitalSignsSchema.safeParse({ systolicBp: true }).success).toBe(false);
            expect(patientVitalSignsSchema.safeParse({ heartRate: '72.5' }).success).toBe(false);
        });

        it('deve rejeitar pressão diastólica igual ou maior que pressão sistólica', () => {
            const equalBp = patientVitalSignsSchema.safeParse({ systolicBp: 120, diastolicBp: 120 });
            expect(equalBp.success).toBe(false);

            const invertedBp = patientVitalSignsSchema.safeParse({ systolicBp: 100, diastolicBp: 130 });
            expect(invertedBp.success).toBe(false);
            if (!invertedBp.success) {
                expect(invertedBp.error.issues[0]?.path).toEqual(['diastolicBp']);
            }
        });

        it('deve aceitar todos os campos vazios ou nulos normalizando-os para null', () => {
            const parsed = patientVitalSignsSchema.parse({
                systolicBp: '',
                diastolicBp: null,
                temperatureCelsius: '   ',
            });
            expect(parsed).toEqual({
                systolicBp: null,
                diastolicBp: null,
                heartRate: null,
                respiratoryRate: null,
                temperatureCelsius: null,
                oxygenSaturation: null,
                weightKg: null,
                heightCm: null,
                capillaryGlucoseMgDl: null,
            });
        });
    });

    describe('updatePatientClinicalEvolutionSchema', () => {
        it('deve exigir expectedUpdatedAt válido e ao menos um campo atualizável', () => {
            expect(updatePatientClinicalEvolutionSchema.safeParse({ plan: 'Nova conduta médica.' }).success).toBe(false);
            expect(updatePatientClinicalEvolutionSchema.safeParse({ expectedUpdatedAt: null, plan: 'Nova conduta médica.' }).success).toBe(false);
            expect(updatePatientClinicalEvolutionSchema.safeParse({ expectedUpdatedAt: true, plan: 'Nova conduta médica.' }).success).toBe(false);
            expect(updatePatientClinicalEvolutionSchema.safeParse({ expectedUpdatedAt: '2026-12-16T10:00:00.000Z' }).success).toBe(false);

            const valid = updatePatientClinicalEvolutionSchema.safeParse({
                expectedUpdatedAt: '2026-12-16T10:00:00.000Z',
                plan: 'Ajustada posologia da medicação contínua.',
            });
            expect(valid.success).toBe(true);
            if (valid.success) {
                expect(valid.data.expectedUpdatedAt).toEqual(new Date('2026-12-16T10:00:00.000Z'));
            }
        });
    });

    describe('patientClinicalEvolutionParamsSchema & patientClinicalEvolutionsListQuerySchema', () => {
        it('deve validar UUIDs de params e filtros de listagem com cursor válido', () => {
            expect(patientClinicalEvolutionParamsSchema.safeParse({ id: VALID_UUID_A, evolutionId: VALID_UUID_B }).success).toBe(true);
            expect(patientClinicalEvolutionParamsSchema.safeParse({ id: VALID_UUID_A, evolutionId: 'invalido' }).success).toBe(false);

            const cursor = encodePatientClinicalEvolutionCursor({
                occurredAt: new Date('2026-12-16T10:00:00.000Z'),
                occurredAtRaw: '2026-12-16 10:00:00+00',
                id: VALID_UUID_B,
            });

            const parsed = patientClinicalEvolutionsListQuerySchema.parse({
                limit: '30',
                cursor,
                consultationType: 'evaluation',
                departmentId: VALID_UUID_A,
                onlyMine: 'true',
                search: '  cefaleia  ',
                startDate: '2026-12-01T00:00:00.000Z',
                endDate: '2026-12-16T23:59:59.999Z',
            });

            expect(parsed).toEqual({
                limit: 30,
                cursor,
                consultationType: 'evaluation',
                departmentId: VALID_UUID_A,
                onlyMine: true,
                search: 'cefaleia',
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-16T23:59:59.999Z'),
            });

            for (const type of ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up'] as const) {
                expect(patientClinicalEvolutionsListQuerySchema.safeParse({ consultationType: type }).success).toBe(true);
            }
            expect(patientClinicalEvolutionsListQuerySchema.safeParse({ consultationType: 'telemedicine' }).success).toBe(false);
            expect(patientClinicalEvolutionsListQuerySchema.safeParse({ consultationType: 'urgent' }).success).toBe(false);
        });

        it.each([{ limit: 0 }, { limit: 51 }, { onlyMine: 'yes' }, { departmentId: '123' }, { cursor: 'invalido' }, { search: 'a'.repeat(101) }])(
            'deve rejeitar filtros inválidos na query (%o)',
            (badQuery) => {
                expect(patientClinicalEvolutionsListQuerySchema.safeParse(badQuery).success).toBe(false);
            },
        );
    });
});
