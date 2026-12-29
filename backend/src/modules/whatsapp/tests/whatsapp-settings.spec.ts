import { describe, expect, it } from 'vitest';
import { updateWhatsappSessionSettingsSchema } from '../whatsapp.schemas';

describe('[UNIT TEST]: Schema de configurações do WhatsApp', () => {
    it('aceita null e string vazia como limite ilimitado nos campos diários', () => {
        const parsed = updateWhatsappSessionSettingsSchema.parse({
            dailyLimit: null,
            dailyRecommendationLimit: '',
            dailyRecallLimit: 50,
        });

        expect(parsed).toEqual({
            dailyLimit: null,
            dailyRecommendationLimit: null,
            dailyRecallLimit: 50,
        });
    });

    it('converte valores numéricos em string e mantém zero como limite explícito', () => {
        const parsed = updateWhatsappSessionSettingsSchema.parse({
            dailyLimit: '40',
            hourlyLimit: '10',
            dailyRecommendationLimit: 0,
            dailyRecallLimit: '0',
        });

        expect(parsed).toEqual({
            dailyLimit: 40,
            hourlyLimit: 10,
            dailyRecommendationLimit: 0,
            dailyRecallLimit: 0,
        });
    });

    it('aceita mensagens por dia acima de 100 até o máximo configurável', () => {
        expect(updateWhatsappSessionSettingsSchema.parse({ dailyLimit: 101 })).toEqual({ dailyLimit: 101 });
        expect(updateWhatsappSessionSettingsSchema.parse({ dailyLimit: 1000 })).toEqual({ dailyLimit: 1000 });
        expect(() => updateWhatsappSessionSettingsSchema.parse({ dailyLimit: 1001 })).toThrow();
    });

    it('continua validando os limites máximos dos demais campos', () => {
        expect(() => updateWhatsappSessionSettingsSchema.parse({ hourlyLimit: 31 })).toThrow();
        expect(() => updateWhatsappSessionSettingsSchema.parse({ dailyRecommendationLimit: 101 })).toThrow();
        expect(() => updateWhatsappSessionSettingsSchema.parse({ dailyRecallLimit: 101 })).toThrow();
    });

    it('aceita intervalo entre mensagens a partir de 5 segundos e rejeita valores menores', () => {
        expect(updateWhatsappSessionSettingsSchema.parse({ minDelaySeconds: 5, maxDelaySeconds: 10 })).toEqual({
            minDelaySeconds: 5,
            maxDelaySeconds: 10,
        });
        expect(() => updateWhatsappSessionSettingsSchema.parse({ minDelaySeconds: 4 })).toThrow();
        expect(() => updateWhatsappSessionSettingsSchema.parse({ maxDelaySeconds: 5 })).toThrow();
    });
});
