import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import type { IGenerativeAiClient } from '@/modules/ai/gemini.client';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { describe, expect, it, vi } from 'vitest';
import type { IPatientsRepository } from '../registration/patients.repository';
import type { PatientAccessPolicy } from '../shared/patient-access-policy';
import {
    ClinicalEvolutionTextImprovementService,
    type ClinicalEvolutionAiRateLimitPolicy,
} from '../clinical-evolutions/clinical-evolution-text-improvement.service';

const PATIENT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';

interface HarnessOptions {
    permissions?: string[];
    patient?: { id: string } | null;
    aiConfigured?: boolean;
    aiResponse?: unknown;
    rateLimitPolicy?: ClinicalEvolutionAiRateLimitPolicy;
    accessError?: Error;
}

function createHarness(options: HarnessOptions = {}) {
    const permissions = options.permissions ?? [PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE];
    const patient = options.patient === undefined ? { id: PATIENT_ID } : options.patient;
    const patientsRepository = {
        findById: vi.fn().mockResolvedValue(patient),
    };
    const userPermissionsProvider = {
        getPermissions: vi.fn().mockResolvedValue(permissions),
    };
    const aiClient = {
        isConfigured: vi.fn().mockReturnValue(options.aiConfigured ?? true),
        generateJson: vi.fn().mockResolvedValue(
            options.aiResponse === undefined
                ? { improvedText: '  Paciente relata cefaleia há três dias.  ' }
                : options.aiResponse,
        ),
    };
    const patientAccessPolicy = {
        assertCanAccessPatient: options.accessError
            ? vi.fn().mockRejectedValue(options.accessError)
            : vi.fn().mockResolvedValue(undefined),
    };
    const service = new ClinicalEvolutionTextImprovementService(
        patientsRepository as unknown as Pick<IPatientsRepository, 'findById'>,
        userPermissionsProvider as unknown as IUserPermissionsProvider,
        aiClient as unknown as IGenerativeAiClient,
        patientAccessPolicy as unknown as PatientAccessPolicy,
        options.rateLimitPolicy,
    );

    return {
        service,
        patientsRepository,
        userPermissionsProvider,
        aiClient,
        patientAccessPolicy,
    };
}

describe('[UNIT TEST]: Melhoria de texto de evolução clínica - Service', () => {
    describe('[method]: #improveText', () => {
        it('autoriza, valida acesso ao paciente, chama a IA sem dados do paciente e retorna o texto tratado', async () => {
            const harness = createHarness();

            const result = await harness.service.improveText(
                PATIENT_ID,
                { field: 'chiefComplaint', text: 'dor de cabeça há três dias' },
                ACTOR_ID,
            );

            expect(result).toEqual({ improvedText: 'Paciente relata cefaleia há três dias.' });
            expect(harness.userPermissionsProvider.getPermissions).toHaveBeenCalledWith(ACTOR_ID);
            expect(harness.patientsRepository.findById).toHaveBeenCalledWith(PATIENT_ID);
            expect(harness.patientAccessPolicy.assertCanAccessPatient).toHaveBeenCalledWith(
                ACTOR_ID,
                PATIENT_ID,
                'patient_evolution_improve_text',
            );
            expect(harness.aiClient.generateJson).toHaveBeenCalledOnce();

            const aiInput = harness.aiClient.generateJson.mock.calls[0]?.[0] as {
                systemInstruction: string;
                prompt: string;
                maxOutputTokens: number;
            };
            expect(aiInput.systemInstruction).toContain('registros clínicos');
            expect(aiInput.prompt).toContain('Queixa principal');
            expect(aiInput.prompt).toContain('dor de cabeça há três dias');
            expect(aiInput.prompt).not.toContain(PATIENT_ID);
            expect(aiInput.prompt).not.toContain(ACTOR_ID);
            expect(aiInput.maxOutputTokens).toBe(512);
        });

        it.each([
            PERMISSIONS.ALL,
            PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE,
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE,
            PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL,
        ])('permite o uso para quem possui a permissão %s', async (permission) => {
            const harness = createHarness({ permissions: [permission] });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).resolves.toEqual({ improvedText: 'Paciente relata cefaleia há três dias.' });
            expect(harness.aiClient.generateJson).toHaveBeenCalledOnce();
        });

        it('bloqueia com 403 quem não pode criar nem editar evoluções, sem consultar paciente ou IA', async () => {
            const harness = createHarness({ permissions: [PERMISSIONS.PATIENTS_SHOW] });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 403 });

            expect(harness.patientsRepository.findById).not.toHaveBeenCalled();
            expect(harness.patientAccessPolicy.assertCanAccessPatient).not.toHaveBeenCalled();
            expect(harness.aiClient.generateJson).not.toHaveBeenCalled();
        });

        it('retorna 404 quando o paciente não existe', async () => {
            const harness = createHarness({ patient: null });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 404 });

            expect(harness.patientAccessPolicy.assertCanAccessPatient).toHaveBeenCalledWith(ACTOR_ID, PATIENT_ID, 'patient_evolution_improve_text');
            expect(harness.aiClient.generateJson).not.toHaveBeenCalled();
        });

        it('propaga a negação da política de acesso ao paciente sem chamar a IA', async () => {
            const accessError = new AppError('Acesso negado ao paciente.', 403);
            const harness = createHarness({ accessError });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).rejects.toBe(accessError);

            expect(harness.aiClient.generateJson).not.toHaveBeenCalled();
        });

        it('retorna 503 quando o cliente de IA não está configurado', async () => {
            const harness = createHarness({ aiConfigured: false });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });

            expect(harness.aiClient.generateJson).not.toHaveBeenCalled();
        });

        it.each([
            {},
            null,
            'texto',
            { improvedText: 123 },
            { improvedText: '   ' },
        ])('retorna 502 AI_INVALID_RESPONSE para resposta inválida da IA (%o)', async (aiResponse) => {
            const harness = createHarness({ aiResponse });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 502, code: 'AI_INVALID_RESPONSE' });
        });

        it('retorna 502 quando a IA excede o limite específico do campo', async () => {
            const harness = createHarness({
                aiResponse: { improvedText: 'a'.repeat(201) },
            });

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'chiefComplaint', text: 'cefaleia' },
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 502, code: 'AI_INVALID_RESPONSE' });
        });

        it('aceita resposta da IA no limite máximo de 5000 caracteres para campos SOAP', async () => {
            const harness = createHarness({
                aiResponse: { improvedText: 'a'.repeat(5000) },
            });

            const result = await harness.service.improveText(
                PATIENT_ID,
                { field: 'subjective', text: 'texto clínico' },
                ACTOR_ID,
            );

            expect(result.improvedText).toHaveLength(5000);
        });

        it('rejeita actorId vazio antes de consultar permissões', async () => {
            const harness = createHarness();

            await expect(
                harness.service.improveText(
                    PATIENT_ID,
                    { field: 'subjective', text: 'texto clínico' },
                    '',
                ),
            ).rejects.toMatchObject({ statusCode: 401 });

            expect(harness.userPermissionsProvider.getPermissions).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #getImprovementLimit', () => {
        const basePolicy = (
            getStatus: ClinicalEvolutionAiRateLimitPolicy['getStatus'],
        ): ClinicalEvolutionAiRateLimitPolicy => ({
            limit: 30,
            windowMs: 15 * 60 * 1000,
            getStatus,
        });

        it('retorna 503 quando a política de limite não foi injetada', async () => {
            const harness = createHarness();

            await expect(harness.service.getImprovementLimit(ACTOR_ID)).rejects.toMatchObject({
                statusCode: 503,
                code: 'AI_LIMIT_UNAVAILABLE',
            });
        });

        it('retorna a janela completa disponível quando o usuário ainda não possui hits', async () => {
            const getStatus = vi.fn().mockResolvedValue(null);
            const harness = createHarness({ rateLimitPolicy: basePolicy(getStatus) });

            await expect(harness.service.getImprovementLimit(ACTOR_ID)).resolves.toEqual({
                limit: 30,
                windowSeconds: 900,
                used: 0,
                remaining: 30,
                resetAt: null,
            });
            expect(getStatus).toHaveBeenCalledWith(ACTOR_ID);
        });

        it('calcula usado, restante e horário de renovação a partir do contador atual', async () => {
            const resetTime = new Date('2026-12-27T21:45:00.000Z');
            const harness = createHarness({
                rateLimitPolicy: basePolicy(vi.fn().mockResolvedValue({ totalHits: 7, resetTime })),
            });

            await expect(harness.service.getImprovementLimit(ACTOR_ID)).resolves.toEqual({
                limit: 30,
                windowSeconds: 900,
                used: 7,
                remaining: 23,
                resetAt: resetTime.toISOString(),
            });
        });

        it('limita o contador exibido ao máximo e zera o restante quando os hits excedem o limite', async () => {
            const resetTime = new Date('2026-12-27T21:45:00.000Z');
            const harness = createHarness({
                rateLimitPolicy: basePolicy(
                    vi.fn().mockResolvedValue({ totalHits: 45, resetTime }),
                ),
            });

            const status = await harness.service.getImprovementLimit(ACTOR_ID);

            expect(status).toMatchObject({
                used: 30,
                remaining: 0,
                resetAt: resetTime.toISOString(),
            });
        });

        it.each([
            Number.NaN,
            Number.POSITIVE_INFINITY,
            -3,
        ])('trata contador inválido (%s) como zero hits', async (totalHits) => {
            const harness = createHarness({
                rateLimitPolicy: basePolicy(
                    vi.fn().mockResolvedValue({ totalHits, resetTime: new Date() }),
                ),
            });

            await expect(harness.service.getImprovementLimit(ACTOR_ID)).resolves.toEqual({
                limit: 30,
                windowSeconds: 900,
                used: 0,
                remaining: 30,
                resetAt: null,
            });
        });

        it('retorna resetAt nulo quando o horário de renovação é inválido', async () => {
            const harness = createHarness({
                rateLimitPolicy: basePolicy(
                    vi.fn().mockResolvedValue({ totalHits: 2, resetTime: new Date('invalid') }),
                ),
            });

            const status = await harness.service.getImprovementLimit(ACTOR_ID);

            expect(status).toMatchObject({ used: 2, remaining: 28, resetAt: null });
        });

        it('arredonda a janela para cima em segundos quando windowMs não é múltiplo de 1000', async () => {
            const harness = createHarness({
                rateLimitPolicy: {
                    limit: 5,
                    windowMs: 1501,
                    getStatus: vi.fn().mockResolvedValue(null),
                },
            });

            const status = await harness.service.getImprovementLimit(ACTOR_ID);

            expect(status.windowSeconds).toBe(2);
        });
    });
});
