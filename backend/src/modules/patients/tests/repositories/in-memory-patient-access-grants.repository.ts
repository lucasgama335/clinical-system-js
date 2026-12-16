import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { IPatientAccessGrantsRepository, PatientAccessGrantKeyCriteria } from '../../grants/patient-access-grants.repository';
import { CreatePatientAccessGrantPersistenceInput, ListPatientAccessGrantsFilter, PatientAccessGrantRecord, PatientAccessGrantView } from '../../grants/patient-access-grants.types';

export class InMemoryPatientAccessGrantsRepository implements IPatientAccessGrantsRepository {
    public items: PatientAccessGrantRecord[] = [];
    public userNames = new Map<string, string>();
    public patientNames = new Map<string, string>();

    private toView(record: PatientAccessGrantRecord): PatientAccessGrantView {
        return {
            id: record.id,
            grantee: {
                id: record.granteeUserId,
                name: this.userNames.get(record.granteeUserId) ?? record.granteeUserId,
            },
            patient: {
                id: record.patientId,
                name: this.patientNames.get(record.patientId) ?? record.patientId,
            },
            expiresAt: record.expiresAt,
            reason: record.reason,
            grantedBy: record.grantedById
                ? {
                      id: record.grantedById,
                      name: this.userNames.get(record.grantedById) ?? 'Administrador',
                  }
                : null,
            createdAt: record.createdAt,
        };
    }

    async create(data: CreatePatientAccessGrantPersistenceInput): Promise<PatientAccessGrantRecord> {
        const record: PatientAccessGrantRecord = {
            id: randomUUID(),
            ...data,
            createdAt: new Date(),
        };
        this.items.push(record);
        return record;
    }

    async findViewById(id: string): Promise<PatientAccessGrantView | null> {
        const found = this.items.find((item) => item.id === id);
        return found ? this.toView(found) : null;
    }

    async deleteById(id: string): Promise<PatientAccessGrantRecord | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) {
            return null;
        }
        const [removed] = this.items.splice(index, 1);
        return removed;
    }

    async deleteExpiredMatching(criteria: PatientAccessGrantKeyCriteria): Promise<number> {
        const now = criteria.asOf ?? new Date();
        const before = this.items.length;
        this.items = this.items.filter(
            (item) =>
                !(
                    item.granteeUserId === criteria.granteeUserId &&
                    item.patientId === criteria.patientId &&
                    item.expiresAt !== null &&
                    item.expiresAt.getTime() <= now.getTime()
                ),
        );
        return before - this.items.length;
    }

    async findActiveMatching(criteria: PatientAccessGrantKeyCriteria): Promise<PatientAccessGrantRecord | null> {
        const now = criteria.asOf ?? new Date();
        return (
            this.items.find(
                (item) =>
                    item.granteeUserId === criteria.granteeUserId &&
                    item.patientId === criteria.patientId &&
                    (item.expiresAt === null || item.expiresAt.getTime() > now.getTime()),
            ) ?? null
        );
    }

    async listGrants(filter: ListPatientAccessGrantsFilter): Promise<PatientAccessGrantView[]> {
        const now = filter.asOf ?? new Date();
        let filtered = [...this.items];
        if (filter.granteeUserId) {
            filtered = filtered.filter((item) => item.granteeUserId === filter.granteeUserId);
        }
        if (filter.patientId) {
            filtered = filtered.filter((item) => item.patientId === filter.patientId);
        }
        if (!filter.includeExpired) {
            filtered = filtered.filter((item) => item.expiresAt === null || item.expiresAt.getTime() > now.getTime());
        }
        filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return filtered.slice(0, filter.limit ?? 100).map((item) => this.toView(item));
    }

    async hasActiveGrant(granteeUserId: string, patientId: string, asOf = new Date()): Promise<boolean> {
        return this.items.some(
            (item) =>
                item.granteeUserId === granteeUserId &&
                item.patientId === patientId &&
                (item.expiresAt === null || item.expiresAt.getTime() > asOf.getTime()),
        );
    }

    async hasAnyActiveGrant(granteeUserId: string, asOf = new Date()): Promise<boolean> {
        return this.items.some((item) => item.granteeUserId === granteeUserId && (item.expiresAt === null || item.expiresAt.getTime() > asOf.getTime()));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
