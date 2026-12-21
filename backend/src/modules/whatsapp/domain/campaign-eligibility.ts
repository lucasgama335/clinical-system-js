import type { WhatsappCampaignFilters } from '@/database/schemas/whatsapp.schema';
import { isMinorBirthDate, MAX_CONSECUTIVE_IGNORED_RECALLS, REMINDER_FATIGUE_DAYS } from './appointment-reminder';
import { normalizeBrazilianPhone } from './phone';
import type { WhatsappCampaignPatient } from '../repositories/whatsapp-automation.repository';

export type CampaignCategory = 'recommendation' | 'recall';

export interface CampaignExclusionCounts {
    noOptIn: number;
    optedOut: number;
    noWhatsappAccount: number;
    invalidPhone: number;
    fatigueCooldown: number;
    ignoredRecallsLimit: number;
    hasFutureAppointment: number;
}

export interface CampaignEligibilityResult {
    eligible: WhatsappCampaignPatient[];
    excluded: CampaignExclusionCounts;
}

/**
 * Classifica pacientes (já filtrados por dias de inatividade/departamento/profissional/convênio) em elegíveis
 * e excluídos por motivo. Regras de fadiga: retorno 45 dias + no máximo 2 recalls ignorados; recomendação 14 dias.
 */
export function classifyCampaignPatients(
    patients: readonly WhatsappCampaignPatient[],
    input: { category: CampaignCategory; filters: WhatsappCampaignFilters; now: Date },
): CampaignEligibilityResult {
    const { category, filters, now } = input;
    const eligible: WhatsappCampaignPatient[] = [];
    const excluded: CampaignExclusionCounts = {
        noOptIn: 0,
        optedOut: 0,
        noWhatsappAccount: 0,
        invalidPhone: 0,
        fatigueCooldown: 0,
        ignoredRecallsLimit: 0,
        hasFutureAppointment: 0,
    };
    const recallCooldownMs = REMINDER_FATIGUE_DAYS.recall * 86_400_000;
    const recommendationCooldownMs = REMINDER_FATIGUE_DAYS.recommendation * 86_400_000;
    const excludeFuture = filters.excludeWithFutureAppointment !== false;

    for (const patient of patients) {
        if (patient.whatsappOptOutAt) {
            excluded.optedOut += 1;
            continue;
        }
        if (!patient.whatsappOptIn) {
            excluded.noOptIn += 1;
            continue;
        }
        if (patient.whatsappInvalidNumberAt) {
            excluded.noWhatsappAccount += 1;
            continue;
        }
        const guardianRequired = patient.isIncapable || isMinorBirthDate(patient.birthDate, now);
        const phone = guardianRequired ? patient.legalGuardianPhone : patient.phone;
        if (!normalizeBrazilianPhone(phone)) {
            excluded.invalidPhone += 1;
            continue;
        }
        if (category === 'recall') {
            if ((patient.whatsappConsecutiveIgnoredRecalls ?? 0) >= MAX_CONSECUTIVE_IGNORED_RECALLS) {
                excluded.ignoredRecallsLimit += 1;
                continue;
            }
            if (patient.whatsappLastRecallAt && now.getTime() - patient.whatsappLastRecallAt.getTime() < recallCooldownMs) {
                excluded.fatigueCooldown += 1;
                continue;
            }
            if (excludeFuture && patient.hasFutureAppointment) {
                excluded.hasFutureAppointment += 1;
                continue;
            }
        } else if (patient.whatsappLastRecommendationAt && now.getTime() - patient.whatsappLastRecommendationAt.getTime() < recommendationCooldownMs) {
            excluded.fatigueCooldown += 1;
            continue;
        }
        eligible.push(patient);
    }

    return { eligible, excluded };
}
