export type WhatsappMessageCategoryName = 'alert' | 'recommendation' | 'recall';

export interface QuotaLimits {
    dailyLimit: number;
    hourlyLimit: number;
    dailyRecommendationLimit: number;
    dailyRecallLimit: number;
    hardCap: number;
}

export interface QuotaUsage {
    today: number;
    thisHour: number;
    todayByCategory: Record<WhatsappMessageCategoryName, number>;
}

export type QuotaBlockReason = 'daily_limit' | 'hourly_limit' | 'category_daily_limit';

export type QuotaDecision = { allowed: true } | { allowed: false; reason: QuotaBlockReason };

export interface QuotaSummary {
    effectiveDaily: number;
    remainingDaily: number;
    remainingHourly: number;
}

/** Teto diário efetivo = menor valor entre o limite diário da sessão e a trava do ambiente. */
export function computeEffectiveDailyLimit(sessionDailyLimit: number, hardCap: number): number {
    return Math.max(0, Math.min(sessionDailyLimit, hardCap));
}

export function getCategoryDailyCap(limits: QuotaLimits, category: WhatsappMessageCategoryName): number {
    if (category === 'recommendation') {
        return limits.dailyRecommendationLimit;
    }
    if (category === 'recall') {
        return limits.dailyRecallLimit;
    }
    return Number.POSITIVE_INFINITY;
}

export function computeQuotaSummary(limits: QuotaLimits, usage: QuotaUsage): QuotaSummary {
    const effectiveDaily = computeEffectiveDailyLimit(limits.dailyLimit, limits.hardCap);
    return {
        effectiveDaily,
        remainingDaily: Math.max(0, effectiveDaily - usage.today),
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
