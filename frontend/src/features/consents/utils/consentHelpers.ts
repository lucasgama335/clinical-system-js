import type { ApiUserConsent, ConsentPolicyDefinition, ConsentType } from '../types';

export function indexActiveConsentsByType(
    active: readonly ApiUserConsent[] = [],
): Map<ConsentType, ApiUserConsent> {
    const map = new Map<ConsentType, ApiUserConsent>();
    for (const item of active) {
        if (item.revokedAt === null && !map.has(item.type)) {
            map.set(item.type, item);
        }
    }
    return map;
}

export function indexPolicyTitlesByType(
    policies: readonly ConsentPolicyDefinition[] = [],
): Map<ConsentType, string> {
    const map = new Map<ConsentType, string>();
    for (const policy of policies) {
        map.set(policy.type, policy.title);
    }
    return map;
}
