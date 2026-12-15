import { describe, expect, it } from 'vitest';
import { consentTypeParamSchema, registerConsentSchema } from '../schemas/consents.schemas';

describe('[UNIT TEST]: Módulo de Consentimentos - Schemas', () => {
    describe('registerConsentSchema', () => {
        it('deve validar payload válido e fazer trim na versão', () => {
            const parsed = registerConsentSchema.parse({
                type: 'privacy_policy',
                version: '  v1.2.0  ',
            });

            expect(parsed).toEqual({
                type: 'privacy_policy',
                version: 'v1.2.0',
            });
        });

        it('deve rejeitar tipo de consentimento inválido', () => {
            const result = registerConsentSchema.safeParse({
                type: 'invalid_type',
                version: 'v1.0',
            });

            expect(result.success).toBe(false);
        });

        it('deve rejeitar versão vazia ou acima de 50 caracteres', () => {
            expect(registerConsentSchema.safeParse({ type: 'terms_of_service', version: '   ' }).success).toBe(false);
            expect(registerConsentSchema.safeParse({ type: 'terms_of_service', version: 'a'.repeat(51) }).success).toBe(false);
        });
    });

    describe('consentTypeParamSchema', () => {
        it('deve aceitar todos os tipos de consentimento suportados', () => {
            for (const type of ['terms_of_service', 'privacy_policy', 'marketing', 'data_processing']) {
                expect(consentTypeParamSchema.safeParse({ type }).success).toBe(true);
            }
        });

        it('deve rejeitar parâmetro de tipo desconhecido', () => {
            expect(consentTypeParamSchema.safeParse({ type: 'cookies_banner' }).success).toBe(false);
        });
    });
});
