export type WhatsappMessageCategoryName = 'alert' | 'recommendation' | 'recall';

/** Maior valor numérico aceito no campo "Mensagens por dia" (null continua sendo ilimitado). */
export const MAX_DAILY_MESSAGE_LIMIT = 1000;

export interface QuotaLimits {
    dailyLimit: number | null;
    hourlyLimit: number;
    dailyRecommendationLimit: number | null;
    dailyRecallLimit: number | null;
}

export interface QuotaUsage {
    today: number;
    thisHour: number;
    todayByCategory: Record<WhatsappMessageCategoryName, number>;
}

export type QuotaBlockReason = 'daily_limit' | 'hourly_limit' | 'category_daily_limit';

export type QuotaDecision = { allowed: true } | { allowed: false; reason: QuotaBlockReason };

export interface QuotaSummary {
    effectiveDaily: number | null;
    remainingDaily: number;
    remainingHourly: number;
}

/** Limite diário efetivo da sessão; `null` representa ilimitado. */
export function computeEffectiveDailyLimit(sessionDailyLimit: number | null): number | null {
    if (sessionDailyLimit === null) {
        return null;
    }
    return Math.max(0, sessionDailyLimit);
}

export function getCategoryDailyCap(limits: QuotaLimits, category: WhatsappMessageCategoryName): number {
    if (category === 'recommendation') {
        return limits.dailyRecommendationLimit ?? Number.POSITIVE_INFINITY;
    }
    if (category === 'recall') {
        return limits.dailyRecallLimit ?? Number.POSITIVE_INFINITY;
    }
    return Number.POSITIVE_INFINITY;
}

export function computeQuotaSummary(limits: QuotaLimits, usage: QuotaUsage): QuotaSummary {
    const effectiveDaily = computeEffectiveDailyLimit(limits.dailyLimit);
    return {
        effectiveDaily,
        remainingDaily: effectiveDaily === null ? Number.POSITIVE_INFINITY : Math.max(0, effectiveDaily - usage.today),
        remainingHourly: Math.max(0, limits.hourlyLimit - usage.thisHour),
    };
}

export function evaluateQuota(limits: QuotaLimits, usage: QuotaUsage, category: WhatsappMessageCategoryName): QuotaDecision {
    const summary = computeQuotaSummary(limits, usage);
    if (summary.remainingDaily <= 0) {
        return { allowed: false, reason: 'daily_limit' };
    }
    if (summary.remainingHourly <= 0) {
        return { allowed: false, reason: 'hourly_limit' };
    }
    const categoryCap = getCategoryDailyCap(limits, category);
    if (Number.isFinite(categoryCap) && (usage.todayByCategory[category] ?? 0) >= categoryCap) {
        return { allowed: false, reason: 'category_daily_limit' };
    }
    return { allowed: true };
}
