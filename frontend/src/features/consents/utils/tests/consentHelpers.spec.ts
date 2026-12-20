import { describe, expect, it } from 'vitest';
import type { ApiUserConsent, ConsentPolicyDefinition } from '../../types';
import { indexActiveConsentsByType, indexPolicyTitlesByType } from '../consentHelpers';

function makeConsent(
    id: string,
    type: ApiUserConsent['type'],
    revokedAt: string | null,
): ApiUserConsent {
    return {
        id,
        type,
        revokedAt,
        userId: 'u1',
        version: '1.0',
        ipAddress: '127.0.0.1',
        userAgent: null,
        acceptedAt: '2024-01-01T00:00:00.000Z',
    };
}

function makePolicy(type: ConsentPolicyDefinition['type'], title: string) {
    return {
        type,
        title,
        version: '1.0',
        required: true,
        summary: '',
        content: '',
        effectiveAt: '2024-01-01T00:00:00.000Z',
    } satisfies ConsentPolicyDefinition;
}

describe('[UNIT TEST]: auxiliares de consentimentos', () => {
    it('indexa apenas consentimentos ativos mantendo o primeiro por tipo', () => {
        const map = indexActiveConsentsByType([
            makeConsent('1', 'terms_of_service', null),
            makeConsent('2', 'terms_of_service', null),
            makeConsent('3', 'privacy_policy', '2024-02-01T00:00:00.000Z'),
            makeConsent('4', 'marketing', null),
        ]);

        expect(map.size).toBe(2);
        expect(map.get('terms_of_service')?.id).toBe('1');
        expect(map.get('marketing')?.id).toBe('4');
        expect(map.has('privacy_policy')).toBe(false);
    });

    it('aceita lista ausente de consentimentos ativos', () => {
        expect(indexActiveConsentsByType().size).toBe(0);
    });

    it('indexa títulos de políticas por tipo', () => {
        const map = indexPolicyTitlesByType([
            makePolicy('terms_of_service', 'Termos de Uso'),
            makePolicy('privacy_policy', 'Política de Privacidade'),
            makePolicy('terms_of_service', 'Termos Atualizados'),
        ]);

        expect(map.get('terms_of_service')).toBe('Termos Atualizados');
        expect(map.get('privacy_policy')).toBe('Política de Privacidade');
        expect(map.size).toBe(2);
        expect(indexPolicyTitlesByType().size).toBe(0);
    });
});
