import { TransactionClient } from '@/database';
import { SQL, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
    ClinicalEvolutionGrantKeyCriteria,
    IPatientClinicalEvolutionGrantsRepository,
} from '../../repositories/patient-clinical-evolution-grants.repository';
import {
    ActiveClinicalEvolutionGrantMatchCriteria,
    ActiveClinicalEvolutionGrantTargetFilter,
    ClinicalEvolutionGrantRecord,
    ClinicalEvolutionGrantView,
    CreateClinicalEvolutionGrantPersistenceInput,
    ListClinicalEvolutionGrantsFilter,
} from '../../types/patient-clinical-evolution-grants.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InMemoryPatientClinicalEvolutionGrantsRepository implements IPatientClinicalEvolutionGrantsRepository {
    public items: ClinicalEvolutionGrantRecord[] = [];
    public userNames = new Map<string, string>();
    public departmentNames = new Map<string, string>();
    public patientNames = new Map<string, string>();
    private txQueue: Promise<unknown> = Promise.resolve();

    private matchesKeyCriteria(grant: ClinicalEvolutionGrantRecord, criteria: ClinicalEvolutionGrantKeyCriteria): boolean {
        if (grant.granteeUserId !== criteria.granteeUserId) return false;
        if (grant.patientId !== criteria.patientId) return false;
        if (grant.targetType !== criteria.targetType) return false;
        if (criteria.targetType === 'author') {
            return grant.targetAuthorId === criteria.targetAuthorId;
        }
        return grant.targetDepartmentId === criteria.targetDepartmentId;
    }

    private isActiveAt(grant: ClinicalEvolutionGrantRecord, refDate: Date): boolean {
        return grant.expiresAt === null || grant.expiresAt.getTime() > refDate.getTime();
    }

    private toView(grant: ClinicalEvolutionGrantRecord): ClinicalEvolutionGrantView {
        return {
            id: grant.id,
            scopeType: grant.patientId ? 'patient' : 'global',
            targetType: grant.targetType,
            grantee: {
                id: grant.granteeUserId,
                name: this.userNames.get(grant.granteeUserId) ?? 'Profissional',
            },
            patient: grant.patientId
                ? {
                      id: grant.patientId,
                      displayName: this.patientNames.get(grant.patientId) ?? 'Paciente',
                  }
                : null,
            targetAuthor:
                grant.targetType === 'author' && grant.targetAuthorId
                    ? {
                          id: grant.targetAuthorId,
                          name: this.userNames.get(grant.targetAuthorId) ?? 'Profissional',
                      }
                    : null,
            targetDepartment:
                grant.targetType === 'department' && grant.targetDepartmentId
                    ? {
                          id: grant.targetDepartmentId,
                          name: this.departmentNames.get(grant.targetDepartmentId) ?? 'Departamento',
                      }
                    : null,
            expiresAt: grant.expiresAt,
            reason: grant.reason,
            grantedBy: grant.grantedById
                ? {
                      id: grant.grantedById,
                      name: this.userNames.get(grant.grantedById) ?? 'Administrador',
                  }
                : null,
            createdAt: grant.createdAt,
        };
    }

    async create(data: CreateClinicalEvolutionGrantPersistenceInput, _db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord> {
        const record: ClinicalEvolutionGrantRecord = {
            id: randomUUID(),
            granteeUserId: data.granteeUserId,
            patientId: data.patientId,
            targetType: data.targetType,
            targetAuthorId: data.targetAuthorId,
            targetDepartmentId: data.targetDepartmentId,
            expiresAt: data.expiresAt,
            reason: data.reason,
            grantedById: data.grantedById,
            createdAt: new Date(),
        };
        this.items.push(record);
        return { ...record };
    }

    async findById(id: string): Promise<ClinicalEvolutionGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const found = this.items.find((item) => item.id === id);
        return found ? { ...found } : null;
    }

    async findViewById(id: string, _db?: TransactionClient): Promise<ClinicalEvolutionGrantView | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const found = this.items.find((item) => item.id === id);
        return found ? this.toView(found) : null;
    }

    async deleteExpiredMatching(criteria: ClinicalEvolutionGrantKeyCriteria, _db?: TransactionClient): Promise<number> {
        const refDate = criteria.asOf ?? new Date();
        const before = this.items.length;
        this.items = this.items.filter((grant) => {
            if (!this.matchesKeyCriteria(grant, criteria)) {
                return true;
            }
            return this.isActiveAt(grant, refDate);
        });
        return before - this.items.length;
    }

    async findActiveMatching(criteria: ClinicalEvolutionGrantKeyCriteria, _db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null> {
        const refDate = criteria.asOf ?? new Date();
        const found = this.items.find(
            (grant) => this.matchesKeyCriteria(grant, criteria) && this.isActiveAt(grant, refDate),
        );
        return found ? { ...found } : null;
    }

    async deleteById(id: string, _db?: TransactionClient): Promise<ClinicalEvolutionGrantRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) {
            return null;
        }
        const [deleted] = this.items.splice(index, 1);
        return { ...deleted };
    }

    buildActiveGrantSqlCondition(_criteria: ActiveClinicalEvolutionGrantMatchCriteria): SQL {
        return sql`true`;
    }

    async hasActiveReadGrant(criteria: ActiveClinicalEvolutionGrantMatchCriteria): Promise<boolean> {
        if (!UUID_REGEX.test(criteria.granteeUserId) || !UUID_REGEX.test(criteria.patientId)) {
            return false;
        }
        if (!criteria.authorId && !criteria.departmentId) {
            return false;
        }
        const refDate = criteria.asOf ?? new Date();
        return this.items.some((grant) => {
            if (grant.granteeUserId !== criteria.granteeUserId) return false;
            if (!this.isActiveAt(grant, refDate)) return false;
            if (grant.patientId !== null && grant.patientId !== criteria.patientId) return false;
            if (grant.targetType === 'author' && criteria.authorId && grant.targetAuthorId === criteria.authorId) {
                return true;
            }
            if (grant.targetType === 'department' && criteria.departmentId && grant.targetDepartmentId === criteria.departmentId) {
                return true;
            }
            return false;
        });
    }

    async findActiveAuthorAndDepartmentIds(filter: ActiveClinicalEvolutionGrantTargetFilter): Promise<{ authorIds: string[]; departmentIds: string[] }> {
        if (!UUID_REGEX.test(filter.granteeUserId) || !UUID_REGEX.test(filter.patientId)) {
            return { authorIds: [], departmentIds: [] };
        }
        const refDate = filter.asOf ?? new Date();
        const authorIds = new Set<string>();
        const departmentIds = new Set<string>();

        for (const grant of this.items) {
            if (grant.granteeUserId !== filter.granteeUserId) continue;
            if (!this.isActiveAt(grant, refDate)) continue;
            if (grant.patientId !== null && grant.patientId !== filter.patientId) continue;

            if (grant.targetType === 'author' && grant.targetAuthorId) {
                authorIds.add(grant.targetAuthorId);
            } else if (grant.targetType === 'department' && grant.targetDepartmentId) {
                departmentIds.add(grant.targetDepartmentId);
            }
        }

        return {
            authorIds: [...authorIds],
            departmentIds: [...departmentIds],
        };
    }

    async listGrants(filter: ListClinicalEvolutionGrantsFilter): Promise<ClinicalEvolutionGrantView[]> {
        if (filter.granteeUserId && !UUID_REGEX.test(filter.granteeUserId)) {
            return [];
        }
        if (filter.patientId && !UUID_REGEX.test(filter.patientId)) {
            return [];
        }
        const refDate = filter.asOf ?? new Date();
        const filtered = this.items
            .filter((grant) => {
                if (filter.granteeUserId && grant.granteeUserId !== filter.granteeUserId) return false;
                if (filter.patientId && grant.patientId !== null && grant.patientId !== filter.patientId) return false;
                if (!filter.includeExpired && !this.isActiveAt(grant, refDate)) return false;
                return true;
            })
            .sort((a, b) => {
                const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
                return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
            });

        const limited = typeof filter.limit === 'number' ? filtered.slice(0, filter.limit) : filtered;
        return limited.map((grant) => this.toView(grant));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        const run = this.txQueue.then(async () => {
            const snapshot = this.items.map((item) => ({ ...item }));
            try {
                return await fn({} as TransactionClient);
            } catch (error) {
                this.items = snapshot;
                throw error;
            }
        });
        this.txQueue = run.catch(() => undefined);
        return run;
    }
}
