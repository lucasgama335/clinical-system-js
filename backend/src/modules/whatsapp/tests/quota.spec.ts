import { describe, expect, it } from 'vitest';
import {
    computeEffectiveDailyLimit,
    evaluateQuota,
    getCategoryDailyCap,
    MAX_DAILY_MESSAGE_LIMIT,
    type QuotaLimits,
    type QuotaUsage,
} from '../domain/quota';

const limits: QuotaLimits = {
    dailyLimit: 100,
    hourlyLimit: 30,
    dailyRecommendationLimit: 25,
    dailyRecallLimit: 30,
};

function usage(overrides: Partial<QuotaUsage> = {}): QuotaUsage {
    return {
        today: 0,
        thisHour: 0,
        todayByCategory: { alert: 0, recommendation: 0, recall: 0 },
        ...overrides,
    };
}

describe('[UNIT TEST]: Cotas de envio do WhatsApp', () => {
    it('mantém o limite diário configurado sem aplicar trava externa', () => {
        expect(computeEffectiveDailyLimit(null)).toBeNull();
        expect(computeEffectiveDailyLimit(20)).toBe(20);
        expect(computeEffectiveDailyLimit(150)).toBe(150);
        expect(computeEffectiveDailyLimit(0)).toBe(0);
        expect(MAX_DAILY_MESSAGE_LIMIT).toBe(1000);
    });

    it('trata limites diários nulos como sem teto próprio', () => {
        expect(getCategoryDailyCap({ ...limits, dailyRecommendationLimit: null }, 'recommendation')).toBe(Number.POSITIVE_INFINITY);
        expect(getCategoryDailyCap({ ...limits, dailyRecallLimit: null }, 'recall')).toBe(Number.POSITIVE_INFINITY);
        expect(getCategoryDailyCap(limits, 'recommendation')).toBe(25);
        expect(getCategoryDailyCap(limits, 'alert')).toBe(Number.POSITIVE_INFINITY);
    });

    it('permite categorias ilimitadas enquanto a cota diária/horária permitir', () => {
        const unlimitedCategories: QuotaLimits = { ...limits, dailyRecommendationLimit: null, dailyRecallLimit: null };
        const highUsage = usage({ today: 10, thisHour: 1, todayByCategory: { alert: 0, recommendation: 500, recall: 500 } });

        expect(evaluateQuota(unlimitedCategories, highUsage, 'recommendation')).toEqual({ allowed: true });
        expect(evaluateQuota(unlimitedCategories, highUsage, 'recall')).toEqual({ allowed: true });
    });

    it('permite mensagens por dia acima de 100 e também totalmente ilimitado', () => {
        const aboveOldHardCap: QuotaLimits = { ...limits, dailyLimit: 500 };
        expect(evaluateQuota(aboveOldHardCap, usage({ today: 250 }), 'alert')).toEqual({ allowed: true });
        expect(evaluateQuota(aboveOldHardCap, usage({ today: 500 }), 'alert')).toEqual({ allowed: false, reason: 'daily_limit' });

        const unlimitedDaily: QuotaLimits = { ...limits, dailyLimit: null };
        expect(evaluateQuota(unlimitedDaily, usage({ today: 5000 }), 'alert')).toEqual({ allowed: true });
    });

    it('bloqueia recomendações/retornos ao atingir o teto numérico da categoria', () => {
        expect(
            evaluateQuota(limits, usage({ today: 10, todayByCategory: { alert: 0, recommendation: 25, recall: 0 } }), 'recommendation'),
        ).toEqual({ allowed: false, reason: 'category_daily_limit' });
        expect(
            evaluateQuota(limits, usage({ today: 10, todayByCategory: { alert: 0, recommendation: 0, recall: 30 } }), 'recall'),
        ).toEqual({ allowed: false, reason: 'category_daily_limit' });
    });

    it('continua respeitando o limite por hora mesmo com limites diários ilimitados', () => {
        const unlimitedDaily: QuotaLimits = {
            ...limits,
            dailyLimit: null,
            dailyRecommendationLimit: null,
            dailyRecallLimit: null,
            hourlyLimit: 2,
        };
        expect(evaluateQuota(unlimitedDaily, usage({ today: 10, thisHour: 2 }), 'alert')).toEqual({ allowed: false, reason: 'hourly_limit' });
    });
});
