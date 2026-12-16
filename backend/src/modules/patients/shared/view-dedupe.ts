export interface IPatientViewDedupeCache {
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
}

export const PATIENT_VIEW_DEDUPE_TTL_SECONDS = 30;

export async function shouldAuditPatientView(
    cache: IPatientViewDedupeCache | undefined,
    dedupeKey: string,
    ttlSeconds = PATIENT_VIEW_DEDUPE_TTL_SECONDS,
): Promise<boolean> {
    if (!cache) {
        return true;
    }
    try {
        const acquired = await cache.set(dedupeKey, '1', 'EX', ttlSeconds, 'NX');
        return acquired === 'OK';
    } catch {
        // Fail-open: em caso de falha no Redis, garante registro na auditoria LGPD
        return true;
    }
}
