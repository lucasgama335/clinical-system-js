import { TransactionClient } from '@/database';
import { clinicalEvolutionAccessGrants } from '@/database/schema';
import { SQL, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { IPatientClinicalEvolutionGrantsRepository } from '../../repositories/patient-clinical-evolution-grants.repository';
import { ClinicalEvolutionGrantRecord, ClinicalEvolutionGrantView, CreateClinicalEvolutionGrantPersistenceInput } from '../../types/patient-clinical-evolution-grants.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InMemoryPatientClinicalEvolutionGrantsRepository implements IPatientClinicalEvolutionGrantsRepository {
    public items: ClinicalEvolutionGrantRecord[] = [];
    public userNames = new Map<string, string>();
    public departmentNames = new Map<string, string>();
    public patientNames = new Map<string, string>();

    private isActiveAt(grant: ClinicalEvolutionGrantRecord, refDate: Date): boolean {
        return grant.expiresAt === null || grant.expiresAt.getTime() > refDate.getTime();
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

    buildActiveGrantSqlCondition(_options: {
        granteeUserIdColumn: typeof clinicalEvolutionAccessGrants.granteeUserId;
        patientIdColumn: typeof clinicalEvolutionAccessGrants.patientId;
        targetTypeColumn: typeof clinicalEvolutionAccessGrants.targetType;
        targetAuthorIdColumn: typeof clinicalEvolutionAccessGrants.targetAuthorId;
        targetDepartmentIdColumn: typeof clinicalEvolutionAccessGrants.targetDepartmentId;
        expiresAtColumn: typeof clinicalEvolutionAccessGrants.expiresAt;
        granteeUserId: string;
        patientId: string;
        authorId: string | null;
        departmentId: string | null;
        asOf?: Date;
    }): SQL {
        return sql`true`;
    }

    async hasActiveReadGrant(options: { granteeUserId: string; patientId: string; authorId: string | null; departmentId: string | null; asOf?: Date }): Promise<boolean> {
        if (!UUID_REGEX.test(options.granteeUserId) || !UUID_REGEX.test(options.patientId)) {
            return false;
        }
        if (!options.authorId && !options.departmentId) {
            return false;
        }
        const refDate = options.asOf ?? new Date();
        return this.items.some((grant) => {
            if (grant.granteeUserId !== options.granteeUserId) return false;
            if (!this.isActiveAt(grant, refDate)) return false;
            if (grant.patientId !== null && grant.patientId !== options.patientId) return false;
            if (grant.targetType === 'author' && options.authorId && grant.targetAuthorId === options.authorId) {
                return true;
            }
            if (grant.targetType === 'department' && options.departmentId && grant.targetDepartmentId === options.departmentId) {
                return true;
            }
            return false;
        });
    }

    async findActiveAuthorAndDepartmentIds(options: { granteeUserId: string; patientId: string; asOf?: Date }): Promise<{ authorIds: string[]; departmentIds: string[] }> {
        if (!UUID_REGEX.test(options.granteeUserId) || !UUID_REGEX.test(options.patientId)) {
            return { authorIds: [], departmentIds: [] };
        }
        const refDate = options.asOf ?? new Date();
        const authorIds = new Set<string>();
        const departmentIds = new Set<string>();

        for (const grant of this.items) {
            if (grant.granteeUserId !== options.granteeUserId) continue;
            if (!this.isActiveAt(grant, refDate)) continue;
            if (grant.patientId !== null && grant.patientId !== options.patientId) continue;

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

    async listGrants(options: { granteeUserId?: string; patientId?: string; includeExpired: boolean; asOf?: Date }): Promise<ClinicalEvolutionGrantView[]> {
        const refDate = options.asOf ?? new Date();
        const filtered = this.items
            .filter((grant) => {
                if (options.granteeUserId && grant.granteeUserId !== options.granteeUserId) return false;
                if (options.patientId && grant.patientId !== null && grant.patientId !== options.patientId) return false;
                if (!options.includeExpired && !this.isActiveAt(grant, refDate)) return false;
                return true;
            })
            .sort((a, b) => {
                const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
                return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
            });

        return filtered.map((grant) => ({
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
        }));
    }
}
