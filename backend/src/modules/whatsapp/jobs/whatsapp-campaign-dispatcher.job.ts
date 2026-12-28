import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { getZonedParts, zonedDateTimeToUtc } from '../domain/business-hours';
import { classifyCampaignPatients, type CampaignCategory } from '../domain/campaign-eligibility';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappCampaignsRepository } from '../repositories/whatsapp-campaigns.repository';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository } from '../repositories/whatsapp-templates.repository';

const DEFAULT_INTERVAL_MS = 10 * 60_000;
const INITIAL_DELAY_MS = 15_000;
const MAX_BATCH_PER_CYCLE = 50;

export interface WhatsappCampaignDispatcherDeps {
    campaignsRepository: IWhatsappCampaignsRepository;
    templatesRepository: IWhatsappTemplatesRepository;
    automationRepository: IWhatsappAutomationRepository;
    outboxRepository: IWhatsappOutboxRepository;
    sessionsRepository: IWhatsappSessionsRepository;
    intervalMs?: number;
    initialDelayMs?: number;
    now?: () => Date;
}

export interface WhatsappCampaignDispatcherCycleResult {
    enqueued: number;
    completed: number;
}

export interface WhatsappCampaignDispatcherHandle {
    stop(): Promise<void>;
    runOnce(): Promise<WhatsappCampaignDispatcherCycleResult>;
}

async function runDispatcherCycle(deps: WhatsappCampaignDispatcherDeps): Promise<WhatsappCampaignDispatcherCycleResult> {
    const now = deps.now ? deps.now() : new Date();
    const session = await deps.sessionsRepository.getOrCreateDefault();
    const timezone = session.businessHours.timezone || 'America/Sao_Paulo';
    const dayStart = zonedDateTimeToUtc(getZonedParts(now, timezone).dateIso, 0, timezone);
    const usage = await deps.outboxRepository.countSentByCategorySince(dayStart);

    let enqueued = 0;
    let completed = 0;
    const runningCampaigns = await deps.campaignsRepository.findRunning();

    for (const campaign of runningCampaigns) {
        try {
            const template = await deps.templatesRepository.findById(campaign.templateId);
            if (!template || !template.isActive || template.category !== campaign.category) {
                logger.warn(
                    { campaignId: campaign.id, templateId: campaign.templateId },
                    '[WhatsappCampaignDispatcher] Campanha ignorada neste ciclo: template inválido, inativo ou de categoria incompatível.',
                );
                continue;
            }
            const category = campaign.category as CampaignCategory;
            const statsBefore = await deps.campaignsRepository.getStatusCounts(campaign.id);
            const remainingSlots = campaign.maxRecipients - statsBefore.total;
            if (remainingSlots <= 0) {
                if (statsBefore.unfinished === 0) {
                    const closed = deps.campaignsRepository.updateIfStatusIn
                        ? await deps.campaignsRepository.updateIfStatusIn(campaign.id, ['running'], { status: 'completed', completedAt: new Date(now.getTime()) })
                        : await deps.campaignsRepository.update(campaign.id, { status: 'completed', completedAt: new Date(now.getTime()) });
                    if (closed) completed += 1;
                }
                continue;
            }

            const sublimit = category === 'recall' ? session.dailyRecallLimit : session.dailyRecommendationLimit;
            const sentTodayCategory = usage.todayByCategory[category];
            const pendingInCampaign = statsBefore.pending + statsBefore.processing;
            const remainingQuota =
                sublimit === null ? Number.POSITIVE_INFINITY : Math.max(0, sublimit - sentTodayCategory - pendingInCampaign);
            if (remainingQuota <= 0) {
                continue;
            }

            const patients = await deps.automationRepository.findPatientsForCampaign(campaign.filters, now, { eligibleOnly: true, limit: 1000 });
            const { eligible } = classifyCampaignPatients(patients, { category, filters: campaign.filters, now });
            const alreadyEnqueued = await deps.campaignsRepository.findEnqueuedPatientIds(campaign.id);
            const remainingEligible = eligible.filter((patient) => !alreadyEnqueued.has(patient.id));

            if (remainingEligible.length === 0) {
                if (statsBefore.unfinished === 0) {
                    const closed = deps.campaignsRepository.updateIfStatusIn
                        ? await deps.campaignsRepository.updateIfStatusIn(campaign.id, ['running'], { status: 'completed', completedAt: new Date(now.getTime()) })
                        : await deps.campaignsRepository.update(campaign.id, { status: 'completed', completedAt: new Date(now.getTime()) });
                    if (closed) completed += 1;
                }
                continue;
            }

            const latestCampaign = await deps.campaignsRepository.findById(campaign.id);
            if (!latestCampaign || latestCampaign.status !== 'running') {
                continue;
            }

            const batchLimit = Math.min(remainingSlots, remainingQuota, MAX_BATCH_PER_CYCLE, remainingEligible.length);
            let createdCount = 0;
            for (const patient of remainingEligible.slice(0, batchLimit)) {
                const created = await deps.outboxRepository.enqueue({
                    patientId: patient.id,
                    campaignId: campaign.id,
                    templateId: template.id,
                    category,
                    priority: category === 'recall' ? 3 : 2,
                    idempotencyKey: `camp:${campaign.id}:${patient.id}`,
                    scheduledFor: now,
                    expiresAt: null,
                    maxAttempts: 3,
                });
                if (created) {
                    createdCount += 1;
                }
            }
            if (createdCount > 0) {
                usage.todayByCategory[category] += createdCount;
                await deps.campaignsRepository.incrementEnqueued(campaign.id, createdCount);
                enqueued += createdCount;
                logger.info({ campaignId: campaign.id, category, enqueued: createdCount }, '[WhatsappCampaignDispatcher] Itens da campanha enfileirados.');
            }

            const statsAfter = await deps.campaignsRepository.getStatusCounts(campaign.id);
            const allEligibleEnqueued = remainingEligible.length <= createdCount;
            const reachedMaxRecipients = statsAfter.total >= campaign.maxRecipients;
            if (statsAfter.unfinished === 0 && (allEligibleEnqueued || reachedMaxRecipients)) {
                const closed = deps.campaignsRepository.updateIfStatusIn
                    ? await deps.campaignsRepository.updateIfStatusIn(campaign.id, ['running'], { status: 'completed', completedAt: new Date(now.getTime()) })
                    : await deps.campaignsRepository.update(campaign.id, { status: 'completed', completedAt: new Date(now.getTime()) });
                if (closed) {
                    completed += 1;
                    logger.info({ campaignId: campaign.id }, '[WhatsappCampaignDispatcher] Campanha concluída.');
                }
            }
        } catch (error) {
            logger.error({ err: error, campaignId: campaign.id }, '[WhatsappCampaignDispatcher] Falha ao processar campanha.');
            Sentry.captureException(error, { tags: { component: 'whatsapp-campaign-dispatcher' }, extra: { campaignId: campaign.id } });
        }
    }

    return { enqueued, completed };
}

/**
 * Materializa campanhas em andamento em itens do outbox aos poucos, respeitando o sub-teto diário da categoria
 * (retornos/recomendações), o limite de destinatários da campanha e a elegibilidade recalculada a cada ciclo.
 */
export function startWhatsappCampaignDispatcher(deps: WhatsappCampaignDispatcherDeps): WhatsappCampaignDispatcherHandle {
    const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
    const initialDelayMs = deps.initialDelayMs ?? INITIAL_DELAY_MS;

    let stopped = false;
    let timer: NodeJS.Timeout | null = null;
    let activeRun: Promise<WhatsappCampaignDispatcherCycleResult> | null = null;
    let lastErrorReportedAt = 0;

    const runOnce = async (): Promise<WhatsappCampaignDispatcherCycleResult> => {
        if (activeRun) {
            return activeRun;
        }
        const run = (async () => {
            try {
                return await runDispatcherCycle(deps);
            } catch (error) {
                logger.error({ err: error }, '[WhatsappCampaignDispatcher] Falha ao executar ciclo de campanhas.');
                const now = Date.now();
                if (now - lastErrorReportedAt > 60_000) {
                    lastErrorReportedAt = now;
                    Sentry.captureException(error, { tags: { component: 'whatsapp-campaign-dispatcher' } });
                }
                return { enqueued: 0, completed: 0 };
            }
        })();
        activeRun = run;
        try {
            return await run;
        } finally {
            activeRun = null;
        }
    };

    const scheduleNext = (delayMs: number) => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            void tick();
        }, delayMs);
        timer.unref?.();
    };

    const tick = async () => {
        if (stopped) return;
        await runOnce();
        if (!stopped) {
            scheduleNext(intervalMs);
        }
    };

    scheduleNext(initialDelayMs);

    return {
        runOnce,
        async stop(): Promise<void> {
            stopped = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            if (activeRun) {
                await activeRun;
            }
        },
    };
}
