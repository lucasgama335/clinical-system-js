import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { IPatientClinicalEvolutionsRepository } from '../../clinical-evolutions/patient-clinical-evolutions.repository';
import {
    CreatePatientClinicalEvolutionPersistenceInput,
    PatientClinicalEvolutionAccessPolicy,
    PatientClinicalEvolutionAuthorSummary,
    PatientClinicalEvolutionCursor,
    PatientClinicalEvolutionRecord,
    PatientClinicalEvolutionRow,
    PatientClinicalEvolutionsFilters,
    PatientClinicalEvolutionsFindManyResponse,
    PatientClinicalEvolutionView,
    UpdatePatientClinicalEvolutionPersistenceInput,
} from '../../clinical-evolutions/patient-clinical-evolutions.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_PRINT_RESULTS = 500;

export interface InMemoryEvolutionItem extends PatientClinicalEvolutionRecord {
    occurredAtRaw?: string;
}

export class InMemoryPatientClinicalEvolutionsRepository implements IPatientClinicalEvolutionsRepository {
    public items: InMemoryEvolutionItem[] = [];
    public liveDepartmentNames = new Map<string, string>();
    public liveUserNames = new Map<string, string>();

    private toView(item: InMemoryEvolutionItem): PatientClinicalEvolutionRow {
        const resolvedAuthorName = (item.authorId ? this.liveUserNames.get(item.authorId) : undefined) ?? item.authorName?.trim() ?? null;
        const resolvedEditorName = (item.updatedById ? this.liveUserNames.get(item.updatedById) : undefined) ?? item.updatedByName?.trim() ?? null;
        const resolvedDepartmentName = (item.departmentId ? this.liveDepartmentNames.get(item.departmentId) : undefined) ?? item.departmentName?.trim() ?? null;

        return {
            id: item.id,
            patientId: item.patientId,
            consultationType: item.consultationType,
            occurredAt: item.occurredAt,
            chiefComplaint: item.chiefComplaint,
            subjective: item.subjective,
            objective: item.objective,
            assessment: item.assessment,
            plan: item.plan,
            diagnoses: item.diagnoses.map((diagnosis) => ({ ...diagnosis })),
            vitalSigns: item.vitalSigns ? { ...item.vitalSigns } : null,
            author: item.authorId || resolvedAuthorName ? { id: item.authorId, name: resolvedAuthorName ?? 'Profissional da equipe' } : null,
            department: item.departmentId || resolvedDepartmentName ? { id: item.departmentId, name: resolvedDepartmentName ?? 'Departamento' } : null,
            updatedBy: item.updatedById || resolvedEditorName ? { id: item.updatedById, name: resolvedEditorName ?? 'Profissional da equipe' } : null,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            ...(item.occurredAtRaw ? { occurredAtRaw: item.occurredAtRaw } : {}),
        };
    }

    private matchesAccessPolicy(item: InMemoryEvolutionItem, policy: PatientClinicalEvolutionAccessPolicy): boolean {
        if (policy.scope === 'all') {
            return true;
        }
        if (policy.scope !== 'none' && item.authorId !== null && item.authorId === policy.actorId) {
            return true;
        }
        if (policy.scope === 'department' && item.departmentId !== null && policy.departmentIds.includes(item.departmentId)) {
            return true;
        }
        if (item.authorId !== null && policy.grantedAuthorIds?.includes(item.authorId)) {
            return true;
        }
        if (item.departmentId !== null && policy.grantedDepartmentIds?.includes(item.departmentId)) {
            return true;
        }
        return false;
    }

    async findManyByPatient(
        patientId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        limit: number,
        filters?: PatientClinicalEvolutionsFilters,
        cursor?: PatientClinicalEvolutionCursor,
    ): Promise<PatientClinicalEvolutionsFindManyResponse> {
        if (!UUID_REGEX.test(patientId)) {
            return { evolutions: [], hasMore: false };
        }

        let filtered = this.items.filter((item) => item.patientId === patientId && this.matchesAccessPolicy(item, accessPolicy));

        if (filters?.onlyMine) {
            if (accessPolicy.scope === 'none') {
                return { evolutions: [], hasMore: false };
            }
            filtered = filtered.filter((item) => item.authorId === accessPolicy.actorId);
        }

        if (filters?.consultationType) {
            filtered = filtered.filter((item) => item.consultationType === filters.consultationType);
        }

        if (filters?.departmentId) {
            filtered = filtered.filter((item) => item.departmentId === filters.departmentId);
        }

        if (filters?.search && filters.search.trim().length > 0) {
            const term = filters.search.trim().toLowerCase();
            filtered = filtered.filter((item) => {
                const textMatches = [item.chiefComplaint, item.subjective, item.objective, item.assessment, item.plan].some(
                    (field) => typeof field === 'string' && field.toLowerCase().includes(term),
                );
                if (textMatches) return true;
                return item.diagnoses.some((d) => d.code.toLowerCase().includes(term) || d.description.toLowerCase().includes(term));
            });
        }

        if (filters?.startDate) {
            const startMs = filters.startDate.getTime();
            filtered = filtered.filter((item) => item.occurredAt.getTime() >= startMs);
        }

        if (filters?.endDate) {
            const endMs = filters.endDate.getTime();
            filtered = filtered.filter((item) => item.occurredAt.getTime() <= endMs);
        }

        if (cursor) {
            const cursorMs = cursor.occurredAt.getTime();
            filtered = filtered.filter((item) => {
                const itemMs = item.occurredAt.getTime();
                if (itemMs < cursorMs) return true;
                if (itemMs > cursorMs) return false;
                return item.id.localeCompare(cursor.id) < 0;
            });
        }

        filtered.sort((a, b) => {
            const timeDiff = b.occurredAt.getTime() - a.occurredAt.getTime();
            return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
        });

        const hasMore = filtered.length > limit;
        const sliced = hasMore ? filtered.slice(0, limit) : filtered;

        return {
            evolutions: sliced.map((item) => this.toView(item)),
            hasMore,
        };
    }

    async findAuthorsByPatient(patientId: string, accessPolicy: PatientClinicalEvolutionAccessPolicy): Promise<PatientClinicalEvolutionAuthorSummary[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }

        const grouped = new Map<string, PatientClinicalEvolutionAuthorSummary>();
        for (const item of this.items) {
            if (item.patientId !== patientId || !item.authorId || !this.matchesAccessPolicy(item, accessPolicy)) {
                continue;
            }
            const view = this.toView(item);
            const existing = grouped.get(item.authorId);
            if (existing) {
                existing.evolutionsCount += 1;
            } else {
                grouped.set(item.authorId, {
                    id: item.authorId,
                    name: view.author?.name ?? 'Profissional da equipe',
                    evolutionsCount: 1,
                });
            }
        }

        return Array.from(grouped.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    async findAllByPatientAndAuthor(
        patientId: string,
        authorId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        maxResults = DEFAULT_MAX_PRINT_RESULTS,
    ): Promise<{ evolutions: PatientClinicalEvolutionView[]; truncated: boolean }> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(authorId)) {
            return { evolutions: [], truncated: false };
        }

        const filtered = this.items
            .filter((item) => item.patientId === patientId && item.authorId === authorId && this.matchesAccessPolicy(item, accessPolicy))
            .sort((a, b) => {
                const timeDiff = b.occurredAt.getTime() - a.occurredAt.getTime();
                return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
            });

        const boundedMax = Math.max(1, Math.min(maxResults, DEFAULT_MAX_PRINT_RESULTS));
        const truncated = filtered.length > boundedMax;
        const sliced = truncated ? filtered.slice(0, boundedMax) : filtered;

        return {
            evolutions: sliced.map((item) => {
                const { occurredAtRaw: _raw, ...view } = this.toView(item);
                return view;
            }),
            truncated,
        };
    }

    async findByIdAndPatientId(id: string, patientId: string): Promise<PatientClinicalEvolutionView | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const found = this.items.find((item) => item.id === id && item.patientId === patientId);
        if (!found) return null;
        const { occurredAtRaw: _raw, ...view } = this.toView(found);
        return view;
    }

    async findByIdAndPatientIdForUpdate(id: string, patientId: string, _db: TransactionClient): Promise<PatientClinicalEvolutionRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const found = this.items.find((item) => item.id === id && item.patientId === patientId);
        if (!found) return null;
        return {
            ...found,
            diagnoses: found.diagnoses.map((d) => ({ ...d })),
            vitalSigns: found.vitalSigns ? { ...found.vitalSigns } : null,
        };
    }

    async create(data: CreatePatientClinicalEvolutionPersistenceInput, _db?: TransactionClient): Promise<PatientClinicalEvolutionRecord> {
        const now = new Date();
        const record: InMemoryEvolutionItem = {
            id: randomUUID(),
            patientId: data.patientId,
            authorId: data.authorId,
            authorName: data.authorName,
            departmentId: data.departmentId,
            departmentName: data.departmentName,
            consultationType: data.consultationType,
            occurredAt: data.occurredAt,
            chiefComplaint: data.chiefComplaint,
            subjective: data.subjective,
            objective: data.objective,
            assessment: data.assessment,
            plan: data.plan,
            diagnoses: data.diagnoses.map((d) => ({ ...d })),
            vitalSigns: data.vitalSigns ? { ...data.vitalSigns } : null,
            updatedById: data.updatedById,
            updatedByName: data.updatedByName,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(record);
        return {
            ...record,
            diagnoses: record.diagnoses.map((d) => ({ ...d })),
            vitalSigns: record.vitalSigns ? { ...record.vitalSigns } : null,
        };
    }

    async update(id: string, patientId: string, data: UpdatePatientClinicalEvolutionPersistenceInput, _db?: TransactionClient): Promise<PatientClinicalEvolutionRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const index = this.items.findIndex((item) => item.id === id && item.patientId === patientId);
        if (index === -1) {
            return null;
        }
        const current = this.items[index];
        const updated: InMemoryEvolutionItem = {
            ...current,
            ...data,
            diagnoses: data.diagnoses !== undefined ? data.diagnoses.map((d) => ({ ...d })) : current.diagnoses,
            vitalSigns: data.vitalSigns !== undefined ? (data.vitalSigns ? { ...data.vitalSigns } : null) : current.vitalSigns,
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        };
        this.items[index] = updated;
        return {
            ...updated,
            diagnoses: updated.diagnoses.map((d) => ({ ...d })),
            vitalSigns: updated.vitalSigns ? { ...updated.vitalSigns } : null,
        };
    }

    async delete(id: string, patientId: string, _db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const before = this.items.length;
        this.items = this.items.filter((item) => !(item.id === id && item.patientId === patientId));
        return this.items.length < before;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
