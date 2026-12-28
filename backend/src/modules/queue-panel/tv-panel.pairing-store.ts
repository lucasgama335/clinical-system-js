import { createAesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { redisClient } from '@/common/infra/redis-client.provider';
import { hashToken } from '@/common/utils/hash-token';
import { env } from '@/env';
import crypto from 'node:crypto';

const PAIRING_TTL_SECONDS = 10 * 60;
const PAIRING_KEY_PREFIX = 'tv:pairing:request:';
const PAIRING_CODE_KEY_PREFIX = 'tv:pairing:code:';
const MAX_MEMORY_PAIRINGS = 500;
const MAX_CODE_COLLISION_RETRIES = 5;

const GET_DEL_SCRIPT = `
local val = redis.call('GET', KEYS[1])
if val then
    redis.call('DEL', KEYS[1])
end
return val
`;

const pairingTokenCrypto = createAesGcmCrypto({
    primarySecret: env.JWT_SECRET,
    hkdfSalt: 'tv-pairing-device-token-salt',
    hkdfInfo: 'tv-pairing-device-token-v1',
    aadNamespace: 'tv-pairing:v1',
});

export interface PairingRecord {
    pairingId: string;
    pairingCode: string;
    status: 'pending' | 'approved';
    createdAt: string;
    expiresAt: string;
    deviceToken?: string;
}

interface StoredPairingRecord extends Omit<PairingRecord, 'deviceToken'> {
    encryptedDeviceToken?: string;
}

export class TvPairingStore {
    private readonly memoryById = new Map<string, StoredPairingRecord>();
    private readonly memoryIdByCodeHash = new Map<string, string>();

    private pruneMemoryIfNeeded(): void {
        const nowMs = Date.now();
        for (const [id, entry] of this.memoryById) {
            if (new Date(entry.expiresAt).getTime() <= nowMs) {
                this.memoryById.delete(id);
                this.memoryIdByCodeHash.delete(hashToken(entry.pairingCode));
            }
        }
        while (this.memoryById.size >= MAX_MEMORY_PAIRINGS) {
            const oldestKey = this.memoryById.keys().next().value;
            if (!oldestKey) break;
            const oldest = this.memoryById.get(oldestKey);
            this.memoryById.delete(oldestKey);
            if (oldest) {
                this.memoryIdByCodeHash.delete(hashToken(oldest.pairingCode));
            }
        }
    }

    private toPublicRecord(stored: StoredPairingRecord): PairingRecord {
        const { encryptedDeviceToken, ...rest } = stored;
        if (!encryptedDeviceToken) {
            return rest;
        }
        const deviceToken = pairingTokenCrypto.decrypt(encryptedDeviceToken);
        return deviceToken ? { ...rest, deviceToken } : rest;
    }

    private toStoredRecord(record: PairingRecord): StoredPairingRecord {
        const { deviceToken, ...rest } = record;
        if (!deviceToken) {
            return rest;
        }
        return {
            ...rest,
            encryptedDeviceToken: pairingTokenCrypto.encrypt(deviceToken),
        };
    }

    async createPairing(): Promise<PairingRecord> {
        const now = new Date();
        const expiresAt = new Date(now.getTime() + PAIRING_TTL_SECONDS * 1000);
        for (let attempt = 0; attempt < MAX_CODE_COLLISION_RETRIES; attempt += 1) {
            const pairingId = crypto.randomUUID();
            const digits = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
            const pairingCode = `${digits.slice(0, 3)}-${digits.slice(3)}`;
            const codeHash = hashToken(pairingCode);
            const record: PairingRecord = {
                pairingId,
                pairingCode,
                status: 'pending',
                createdAt: now.toISOString(),
                expiresAt: expiresAt.toISOString(),
            };
            const stored = this.toStoredRecord(record);
            try {
                const reserved = await redisClient.set(`${PAIRING_CODE_KEY_PREFIX}${codeHash}`, pairingId, 'EX', PAIRING_TTL_SECONDS, 'NX');
                if (reserved !== 'OK') {
                    continue;
                }
                await redisClient.set(`${PAIRING_KEY_PREFIX}${pairingId}`, JSON.stringify(stored), 'EX', PAIRING_TTL_SECONDS);
                return record;
            } catch {
                this.pruneMemoryIfNeeded();
                if (this.memoryIdByCodeHash.has(codeHash)) {
                    continue;
                }
                this.memoryById.set(pairingId, stored);
                this.memoryIdByCodeHash.set(codeHash, pairingId);
                return record;
            }
        }
        throw new Error('Não foi possível gerar um código de pareamento único.');
    }

    async findByPairingId(pairingId: string): Promise<PairingRecord | null> {
        const stored = await this.getStoredWithFallback(pairingId);
        if (!stored) return null;
        if (new Date(stored.expiresAt).getTime() <= Date.now()) {
            await this.deletePairing(pairingId, stored.pairingCode);
            return null;
        }
        return this.toPublicRecord(stored);
    }

    async consumeApproved(pairingId: string): Promise<PairingRecord | null> {
        const stored = await this.getStoredWithFallback(pairingId);
        if (!stored) return null;
        if (new Date(stored.expiresAt).getTime() <= Date.now()) {
            await this.deletePairing(pairingId, stored.pairingCode);
            return null;
        }
        if (stored.status !== 'approved') {
            return this.toPublicRecord(stored);
        }
        let consumedRaw: string | null = null;
        try {
            const raw = await redisClient.eval(GET_DEL_SCRIPT, 1, `${PAIRING_KEY_PREFIX}${pairingId}`);
            consumedRaw = typeof raw === 'string' ? raw : null;
        } catch {
            // fallback memória abaixo
        }
        if (consumedRaw) {
            this.memoryById.delete(pairingId);
            this.memoryIdByCodeHash.delete(hashToken(stored.pairingCode));
            return this.toPublicRecord(JSON.parse(consumedRaw) as StoredPairingRecord);
        }
        const fromMemory = this.memoryById.get(pairingId);
        if (fromMemory) {
            this.memoryById.delete(pairingId);
            this.memoryIdByCodeHash.delete(hashToken(fromMemory.pairingCode));
            return this.toPublicRecord(fromMemory);
        }
        return null;
    }

    async findByCode(pairingCode: string): Promise<PairingRecord | null> {
        const codeHash = hashToken(pairingCode);
        let pairingId: string | null;
        try {
            pairingId = await redisClient.get(`${PAIRING_CODE_KEY_PREFIX}${codeHash}`);
        } catch {
            pairingId = this.memoryIdByCodeHash.get(codeHash) ?? null;
        }
        if (!pairingId) return null;
        return this.findByPairingId(pairingId);
    }

    async claimByCode(pairingCode: string): Promise<PairingRecord | null> {
        const codeHash = hashToken(pairingCode);
        let pairingId: string | null;
        try {
            const raw = await redisClient.eval(GET_DEL_SCRIPT, 1, `${PAIRING_CODE_KEY_PREFIX}${codeHash}`);
            pairingId = typeof raw === 'string' ? raw : null;
        } catch {
            pairingId = this.memoryIdByCodeHash.get(codeHash) ?? null;
        }
        this.memoryIdByCodeHash.delete(codeHash);
        if (!pairingId) return null;
        return this.findByPairingId(pairingId);
    }

    async markApproved(record: PairingRecord, deviceToken: string): Promise<PairingRecord> {
        const approved: PairingRecord = { ...record, status: 'approved', deviceToken };
        const stored = this.toStoredRecord(approved);
        const codeHash = hashToken(record.pairingCode);
        try {
            await redisClient.set(`${PAIRING_KEY_PREFIX}${record.pairingId}`, JSON.stringify(stored), 'EX', PAIRING_TTL_SECONDS);
            await redisClient.del(`${PAIRING_CODE_KEY_PREFIX}${codeHash}`);
        } catch {
            this.pruneMemoryIfNeeded();
            this.memoryById.set(record.pairingId, stored);
        }
        this.memoryIdByCodeHash.delete(codeHash);
        return approved;
    }

    private async getStoredWithFallback(pairingId: string): Promise<StoredPairingRecord | null> {
        try {
            const raw = await redisClient.get(`${PAIRING_KEY_PREFIX}${pairingId}`);
            if (raw) return JSON.parse(raw) as StoredPairingRecord;
        } catch {
            return this.memoryById.get(pairingId) ?? null;
        }
        return this.memoryById.get(pairingId) ?? null;
    }

    private async deletePairing(pairingId: string, pairingCode?: string): Promise<void> {
        this.memoryById.delete(pairingId);
        if (pairingCode) {
            this.memoryIdByCodeHash.delete(hashToken(pairingCode));
        }
        try {
            await redisClient.del(`${PAIRING_KEY_PREFIX}${pairingId}`);
        } catch {
            // ignore
        }
    }
}
