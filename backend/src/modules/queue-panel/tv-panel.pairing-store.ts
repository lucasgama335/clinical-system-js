import { redisClient } from '@/common/infra/redis-client.provider';
import { hashToken } from '@/common/utils/hash-token';
import crypto from 'node:crypto';

const PAIRING_TTL_SECONDS = 10 * 60;
const PAIRING_KEY_PREFIX = 'tv:pairing:request:';
const PAIRING_CODE_KEY_PREFIX = 'tv:pairing:code:';

export interface PairingRecord {
    pairingId: string;
    pairingCode: string;
    status: 'pending' | 'approved';
    createdAt: string;
    expiresAt: string;
    deviceToken?: string;
}

export class TvPairingStore {
    private readonly memoryById = new Map<string, PairingRecord>();
    private readonly memoryIdByCodeHash = new Map<string, string>();

    async createPairing(): Promise<PairingRecord> {
        const pairingId = crypto.randomUUID();
        const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
        const pairingCode = `${digits.slice(0, 3)}-${digits.slice(3)}`;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + PAIRING_TTL_SECONDS * 1000);
        const record: PairingRecord = {
            pairingId,
            pairingCode,
            status: 'pending',
            createdAt: now.toISOString(),
            expiresAt: expiresAt.toISOString(),
        };
        const saved = await this.saveWithFallback(record, PAIRING_TTL_SECONDS);
        if (!saved) {
            throw new Error('Não foi possível armazenar a solicitação de pareamento.');
        }
        return record;
    }

    async findByPairingId(pairingId: string): Promise<PairingRecord | null> {
        const record = await this.getWithFallback(pairingId);
        if (!record) return null;
        if (new Date(record.expiresAt).getTime() <= Date.now()) {
            await this.deletePairing(pairingId);
            return null;
        }
        return record;
    }

    async findByCode(pairingCode: string): Promise<PairingRecord | null> {
        const codeHash = hashToken(pairingCode);
        let pairingId: string | null = null;
        try {
            pairingId = await redisClient.get(`${PAIRING_CODE_KEY_PREFIX}${codeHash}`);
        } catch {
            // fallback para memória local abaixo
        }
        if (!pairingId) {
            pairingId = this.memoryIdByCodeHash.get(codeHash) ?? null;
        }
        if (!pairingId) return null;
        return this.findByPairingId(pairingId);
    }

    async markApproved(record: PairingRecord, deviceToken: string): Promise<PairingRecord> {
        const approved: PairingRecord = { ...record, status: 'approved', deviceToken };
        await this.saveWithFallback(approved, PAIRING_TTL_SECONDS);
        try {
            await redisClient.del(`${PAIRING_CODE_KEY_PREFIX}${hashToken(record.pairingCode)}`);
        } catch {
            // fallback local
        }
        this.memoryIdByCodeHash.delete(hashToken(record.pairingCode));
        return approved;
    }

    private async saveWithFallback(record: PairingRecord, ttlSeconds: number): Promise<boolean> {
        this.memoryById.set(record.pairingId, record);
        this.memoryIdByCodeHash.set(hashToken(record.pairingCode), record.pairingId);
        try {
            await redisClient.set(`${PAIRING_KEY_PREFIX}${record.pairingId}`, JSON.stringify(record), 'EX', ttlSeconds);
            if (record.status === 'pending') {
                await redisClient.set(
                    `${PAIRING_CODE_KEY_PREFIX}${hashToken(record.pairingCode)}`,
                    record.pairingId,
                    'EX',
                    ttlSeconds,
                );
            }
            return true;
        } catch {
            return true;
        }
    }

    private async getWithFallback(pairingId: string): Promise<PairingRecord | null> {
        try {
            const raw = await redisClient.get(`${PAIRING_KEY_PREFIX}${pairingId}`);
            if (raw) return JSON.parse(raw) as PairingRecord;
        } catch {
            // fallback local
        }
        return this.memoryById.get(pairingId) ?? null;
    }

    private async deletePairing(pairingId: string): Promise<void> {
        this.memoryById.delete(pairingId);
        try {
            await redisClient.del(`${PAIRING_KEY_PREFIX}${pairingId}`);
        } catch {
            // ignore
        }
    }
}
