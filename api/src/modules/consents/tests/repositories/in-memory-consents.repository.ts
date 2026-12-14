import { randomUUID } from 'node:crypto';
import { IConsentsRepository } from '../../repositories/consents.repository';
import { ConsentType, GrantConsentInput, UserConsent } from '../../types/consents.types';

export class InMemoryConsentsRepository implements IConsentsRepository {
    public items: UserConsent[] = [];

    async grantConsent(data: GrantConsentInput): Promise<UserConsent> {
        const existingActive = this.items.find((item) => item.userId === data.userId && item.type === data.type && item.revokedAt === null);

        if (existingActive && existingActive.version === data.version) {
            return existingActive;
        }

        const now = new Date();

        if (existingActive) {
            for (const item of this.items) {
                if (item.userId === data.userId && item.type === data.type && item.revokedAt === null) {
                    item.revokedAt = now;
                }
            }
        }

        const created: UserConsent = {
            id: randomUUID(),
            userId: data.userId,
            type: data.type,
            version: data.version,
            ipAddress: data.ipAddress,
            userAgent: data.userAgent,
            acceptedAt: now,
            revokedAt: null,
        };

        this.items.push(created);
        return created;
    }

    async findActiveByUserId(userId: string): Promise<UserConsent[]> {
        return this.items.filter((item) => item.userId === userId && item.revokedAt === null).sort((a, b) => b.acceptedAt.getTime() - a.acceptedAt.getTime());
    }

    async findAllByUserId(userId: string): Promise<UserConsent[]> {
        return this.items.filter((item) => item.userId === userId).sort((a, b) => b.acceptedAt.getTime() - a.acceptedAt.getTime());
    }

    async revokeActiveByType(userId: string, type: ConsentType): Promise<UserConsent | null> {
        const active = this.items.find((item) => item.userId === userId && item.type === type && item.revokedAt === null);
        if (!active) {
            return null;
        }

        active.revokedAt = new Date();
        return active;
    }

    async grantConsentsBatch(inputs: GrantConsentInput[]): Promise<UserConsent[]> {
        const results: UserConsent[] = [];
        for (const item of inputs) {
            results.push(await this.grantConsent(item));
        }
        return results;
    }
}
