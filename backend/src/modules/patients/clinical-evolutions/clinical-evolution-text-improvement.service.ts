import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import type { IGenerativeAiClient } from '@/modules/ai/gemini.client';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import z from 'zod';
import { IPatientsRepository } from '../registration/patients.repository';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { buildClinicalEvolutionImprovementPrompt } from './clinical-evolution-ai.prompts';
import {
    CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS,
    type ImproveClinicalEvolutionTextDTO,
} from './clinical-evolution-text-improvement.schemas';

const geminiResponseSchema = z.object({
    improvedText: z.string(),
});

export interface ImproveClinicalEvolutionTextResult {
    improvedText: string;
}

export interface ClinicalEvolutionAiRateLimitPolicy {
    limit: number;
    windowMs: number;
    getStatus(actorId: string): Promise<{ totalHits: number; resetTime?: Date } | null>;
}

export interface ClinicalEvolutionAiLimitStatus {
    limit: number;
    windowSeconds: number;
    used: number;
    remaining: number;
    resetAt: string | null;
}

export class ClinicalEvolutionTextImprovementService {
    constructor(
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly aiClient: IGenerativeAiClient,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly rateLimitPolicy?: ClinicalEvolutionAiRateLimitPolicy,
    ) {}

    async getImprovementLimit(actorId: string): Promise<ClinicalEvolutionAiLimitStatus> {
        assertActorId(actorId);
        if (!this.rateLimitPolicy) {
            throw new AppError('Limite de uso da IA indisponível.', 503, 'AI_LIMIT_UNAVAILABLE');
        }

        const status = await this.rateLimitPolicy.getStatus(actorId);
        const rawTotalHits = status?.totalHits;
        const usedRaw =
            typeof rawTotalHits === 'number' && Number.isFinite(rawTotalHits)
                ? Math.max(rawTotalHits, 0)
                : 0;
        const limit = this.rateLimitPolicy.limit;
        const resetTime = status?.resetTime;
        return {
            limit,
            windowSeconds: Math.ceil(this.rateLimitPolicy.windowMs / 1000),
            used: Math.min(usedRaw, limit),
            remaining: Math.max(0, limit - usedRaw),
            resetAt:
                usedRaw > 0 && resetTime instanceof Date && !Number.isNaN(resetTime.getTime())
                    ? resetTime.toISOString()
                    : null,
        };
    }

    async improveText(
        patientId: string,
        data: ImproveClinicalEvolutionTextDTO,
        actorId: string,
    ): Promise<ImproveClinicalEvolutionTextResult> {
        assertActorId(actorId);

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canImprove =
            actorPermissions.includes(PERMISSIONS.ALL) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE) ||
            actorPermissions.includes(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL);
        if (!canImprove) {
            throw new AppError(
                'Acesso negado. Você não possui permissão para criar ou editar evoluções clínicas.',
                403,
            );
        }

        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        await this.patientAccessPolicy?.assertCanAccessPatient(
            actorId,
            patient.id,
            'patient_evolution_improve_text',
        );

        if (!this.aiClient.isConfigured()) {
            throw new AppError(
                'Integração com IA não configurada. Defina GEMINI_API_KEY no servidor.',
                503,
                'AI_NOT_CONFIGURED',
            );
        }

        const prompt = buildClinicalEvolutionImprovementPrompt(data.field, data.text);
        const rawResponse = await this.aiClient.generateJson({
            systemInstruction: prompt.systemInstruction,
            prompt: prompt.prompt,
            maxOutputTokens: prompt.maxOutputTokens,
        });

        const parsed = geminiResponseSchema.safeParse(rawResponse);
        const improvedText = parsed.success ? parsed.data.improvedText.trim() : '';
        const limit = CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS[data.field];

        if (!parsed.success || improvedText.length === 0) {
            throw new AppError(
                'A IA retornou uma resposta inválida. Tente novamente em instantes.',
                502,
                'AI_INVALID_RESPONSE',
            );
        }
        if (improvedText.length > limit) {
            throw new AppError(
                'A IA retornou um texto que excede o limite do campo. Tente novamente.',
                502,
                'AI_INVALID_RESPONSE',
            );
        }

        return { improvedText };
    }
}
