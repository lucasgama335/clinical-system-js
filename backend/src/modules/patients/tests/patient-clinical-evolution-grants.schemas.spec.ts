import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClinicalEvolutionGrantSchema, grantIdParamSchema, listClinicalEvolutionGrantsQuerySchema } from '../schemas/patient-clinical-evolution-grants.schemas';

const VALID_UUID_A = '123e4567-e89b-42d3-a456-426614174000';
const VALID_UUID_B = '123e4567-e89b-42d3-a456-426614174001';
const VALID_UUID_C = '123e4567-e89b-42d3-a456-426614174002';

describe('[UNIT TEST]: Módulo de Pacientes - Concessões de Leitura (Schemas)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve validar concessão global por autor sem expiração e normalizar strings vazias para null', () => {
        const parsed = createClinicalEvolutionGrantSchema.parse({
            granteeUserId: VALID_UUID_A,
            patientId: '',
            targetType: 'author',
            targetAuthorId: VALID_UUID_B,
            targetDepartmentId: '',
            expiresAt: '',
            reason: '   ',
        });

        expect(parsed).toEqual({
            granteeUserId: VALID_UUID_A,
            patientId: null,
            targetType: 'author',
            targetAuthorId: VALID_UUID_B,
            targetDepartmentId: null,
            expiresAt: null,
            reason: null,
        });
    });

    it('deve validar concessão por paciente e departamento com data de expiração futura', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

        const parsed = createClinicalEvolutionGrantSchema.parse({
            granteeUserId: VALID_UUID_A,
            patientId: VALID_UUID_C,
            targetType: 'department',
            targetDepartmentId: VALID_UUID_B,
            expiresAt: '2026-12-17T12:00:00.000Z',
            reason: 'Cobertura temporária de plantão',
        });

        expect(parsed).toEqual({
            granteeUserId: VALID_UUID_A,
            patientId: VALID_UUID_C,
            targetType: 'department',
            targetAuthorId: null,
            targetDepartmentId: VALID_UUID_B,
            expiresAt: new Date('2026-12-17T12:00:00.000Z'),
            reason: 'Cobertura temporária de plantão',
        });
    });

    it('deve rejeitar combinações inválidas de alvo, auto-concessão e expiração no passado/iminente', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

        // targetType=author sem targetAuthorId
        expect(
            createClinicalEvolutionGrantSchema.safeParse({
                granteeUserId: VALID_UUID_A,
                targetType: 'author',
            }).success,
        ).toBe(false);

        // targetType=author enviando targetDepartmentId
        expect(
            createClinicalEvolutionGrantSchema.safeParse({
                granteeUserId: VALID_UUID_A,
                targetType: 'author',
                targetAuthorId: VALID_UUID_B,
                targetDepartmentId: VALID_UUID_C,
            }).success,
        ).toBe(false);

        // targetType=department sem targetDepartmentId
        expect(
            createClinicalEvolutionGrantSchema.safeParse({
                granteeUserId: VALID_UUID_A,
                targetType: 'department',
            }).success,
        ).toBe(false);

        // Beneficiário igual ao autor alvo
        expect(
            createClinicalEvolutionGrantSchema.safeParse({
                granteeUserId: VALID_UUID_A,
                targetType: 'author',
                targetAuthorId: VALID_UUID_A,
            }).success,
        ).toBe(false);

        // Data de expiração passada ou dentro da margem de 30s
        expect(
            createClinicalEvolutionGrantSchema.safeParse({
                granteeUserId: VALID_UUID_A,
                targetType: 'author',
                targetAuthorId: VALID_UUID_B,
                expiresAt: '2026-12-16T11:59:00.000Z',
            }).success,
        ).toBe(false);
    });

    it('deve validar grantIdParamSchema e listClinicalEvolutionGrantsQuerySchema', () => {
        expect(grantIdParamSchema.safeParse({ grantId: VALID_UUID_A }).success).toBe(true);
        expect(grantIdParamSchema.safeParse({ grantId: 'nao-uuid' }).success).toBe(false);

        const query = listClinicalEvolutionGrantsQuerySchema.parse({
            granteeUserId: VALID_UUID_A,
            patientId: VALID_UUID_C,
            includeExpired: 'true',
        });
        expect(query).toEqual({
            granteeUserId: VALID_UUID_A,
            patientId: VALID_UUID_C,
            includeExpired: true,
            limit: 100,
        });

        expect(
            listClinicalEvolutionGrantsQuerySchema.parse({
                limit: '25',
            }),
        ).toEqual({
            includeExpired: false,
            limit: 25,
        });
        expect(
            listClinicalEvolutionGrantsQuerySchema.safeParse({
                limit: '500',
            }).success,
        ).toBe(false);
    });
});
