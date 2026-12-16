import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import {
    ActiveAppointmentGrantsByUser,
    AppointmentGrantKeyCriteria,
    IAppointmentGrantsRepository,
} from '../../repositories/appointment-grants.repository';
import {
    AppointmentGrantRecord,
    AppointmentGrantView,
    CreateAppointmentGrantPersistenceInput,
    ListAppointmentGrantsFilter,
} from '../../types/appointments.types';

export class InMemoryAppointmentGrantsRepository implements IAppointmentGrantsRepository {
    public items: AppointmentGrantRecord[] = [];
    public userNames = new Map<string, string>();

    private toView(record: AppointmentGrantRecord): AppointmentGrantView {
        return {
            id: record.id,
            grantee: {
                id: record.granteeUserId,
                name: this.userNames.get(record.granteeUserId) ?? record.granteeUserId,
            },
            targetProfessional: {
                id: record.targetProfessionalId,
                name: this.userNames.get(record.targetProfessionalId) ?? record.targetProfessionalId,
            },
            accessLevel: record.accessLevel,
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

    async create(data: CreateAppointmentGrantPersistenceInput): Promise<AppointmentGrantRecord> {
        const record: AppointmentGrantRecord = {
            id: randomUUID(),
            ...data,
            createdAt: new Date(),
        };
        this.items.push(record);
        return record;
    }

    async findViewById(id: string): Promise<AppointmentGrantView | null> {
        const found = this.items.find((item) => item.id === id);
        return found ? this.toView(found) : null;
    }

    async deleteById(id: string): Promise<AppointmentGrantRecord | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) {
            return null;
        }
        const [removed] = this.items.splice(index, 1);
        return removed;
    }

    async deleteExpiredMatching(criteria: AppointmentGrantKeyCriteria): Promise<number> {
        const now = criteria.asOf ?? new Date();
        const before = this.items.length;
        this.items = this.items.filter(
            (item) =>
                !(
                    item.granteeUserId === criteria.granteeUserId &&
                    item.targetProfessionalId === criteria.targetProfessionalId &&
                    item.expiresAt !== null &&
                    item.expiresAt.getTime() <= now.getTime()
                ),
        );
        return before - this.items.length;
    }

    async findActiveMatching(criteria: AppointmentGrantKeyCriteria): Promise<AppointmentGrantRecord | null> {
        const now = criteria.asOf ?? new Date();
        return (
            this.items.find(
                (item) =>
                    item.granteeUserId === criteria.granteeUserId &&
                    item.targetProfessionalId === criteria.targetProfessionalId &&
                    (item.expiresAt === null || item.expiresAt.getTime() > now.getTime()),
            ) ?? null
        );
    }

    async listGrants(filter: ListAppointmentGrantsFilter): Promise<AppointmentGrantView[]> {
        const now = filter.asOf ?? new Date();
        let filtered = [...this.items];
        if (filter.granteeUserId) {
            filtered = filtered.filter((item) => item.granteeUserId === filter.granteeUserId);
        }
        if (filter.targetProfessionalId) {
            filtered = filtered.filter((item) => item.targetProfessionalId === filter.targetProfessionalId);
        }
        if (!filter.includeExpired) {
            filtered = filtered.filter((item) => item.expiresAt === null || item.expiresAt.getTime() > now.getTime());
        }
        filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return filtered.slice(0, filter.limit ?? 100).map((item) => this.toView(item));
    }

    async findActiveGrantsForUser(granteeUserId: string, asOf = new Date()): Promise<ActiveAppointmentGrantsByUser> {
        const readProfessionalIds: string[] = [];
        const manageProfessionalIds: string[] = [];
        for (const item of this.items) {
            if (item.granteeUserId !== granteeUserId) continue;
            if (item.expiresAt !== null && item.expiresAt.getTime() <= asOf.getTime()) continue;
            if (item.accessLevel === 'manage') {
                manageProfessionalIds.push(item.targetProfessionalId);
            } else {
                readProfessionalIds.push(item.targetProfessionalId);
            }
        }
        return { readProfessionalIds, manageProfessionalIds };
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
