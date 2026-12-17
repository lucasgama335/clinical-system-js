import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type { IClinicalServicesRepository } from '../../repositories/clinical-services.repository';
import type {
    ClinicalServiceView,
    ClinicalServicesListFilters,
    CreateClinicalServiceInput,
    ScopedLinkItem,
    UpdateClinicalServiceInput,
} from '../../types/financial-settings.types';

export class InMemoryClinicalServicesRepository implements IClinicalServicesRepository {
    public items = new Map<string, ClinicalServiceView>();
    public departments = new Map<string, string>();
    public professionals = new Map<string, string>();
    public userDepartments = new Map<string, string[]>();

    async findMany(filters: ClinicalServicesListFilters): Promise<{ services: ClinicalServiceView[]; total: number }> {
        let rows = Array.from(this.items.values());

        if (filters.search) {
            const needle = filters.search.toLowerCase();
            rows = rows.filter((item) => item.name.toLowerCase().includes(needle));
        }
        if (filters.category) {
            rows = rows.filter((item) => item.category === filters.category);
        }
        if (filters.departmentId) {
            rows = rows.filter(
                (item) =>
                    item.departmentId === filters.departmentId ||
                    item.departments.some((d) => d.id === filters.departmentId),
            );
        }
        if (filters.professionalId) {
            rows = rows.filter((item) =>
                item.professionals.some((p) => p.id === filters.professionalId),
            );
        }
        if (filters.forProfessionalId || filters.forDepartmentId) {
            const profDeptIds = filters.forProfessionalId
                ? (this.userDepartments.get(filters.forProfessionalId) ?? [])
                : [];
            const targetDeptIds = new Set<string>(profDeptIds);
            if (filters.forDepartmentId) {
                targetDeptIds.add(filters.forDepartmentId);
            }

            rows = rows.filter((item) => {
                if (item.departments.length === 0 && item.professionals.length === 0) {
                    return true;
                }
                if (
                    filters.forProfessionalId &&
                    item.professionals.some((p) => p.id === filters.forProfessionalId)
                ) {
                    return true;
                }
                return item.departments.some((d) => targetDeptIds.has(d.id));
            });
        }
        if (filters.isActive !== undefined) {
            rows = rows.filter((item) => item.isActive === filters.isActive);
        }

        rows.sort((a, b) => a.name.localeCompare(b.name));
        const total = rows.length;
        const offset = (filters.page - 1) * filters.limit;

        return {
            services: rows.slice(offset, offset + filters.limit),
            total,
        };
    }

    async findById(id: string): Promise<ClinicalServiceView | null> {
        return this.items.get(id) ?? null;
    }

    async findByName(name: string, excludeId?: string): Promise<{ id: string; name: string } | null> {
        const needle = name.trim().toLowerCase();
        for (const item of this.items.values()) {
            if (item.id === excludeId) continue;
            if (item.name.trim().toLowerCase() === needle) {
                return { id: item.id, name: item.name };
            }
        }
        return null;
    }

    async departmentExists(departmentId: string): Promise<boolean> {
        return this.departments.has(departmentId);
    }

    async departmentsExist(departmentIds: string[]): Promise<boolean> {
        return departmentIds.every((id) => this.departments.has(id));
    }

    async professionalsExist(professionalIds: string[]): Promise<boolean> {
        return professionalIds.every((id) => this.professionals.has(id));
    }

    async create(
        data: Omit<CreateClinicalServiceInput, 'departmentId'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            createdById: string;
        },
    ): Promise<ClinicalServiceView> {
        const now = new Date();
        const deptIds = data.departmentIds ?? [];
        const profIds = data.professionalIds ?? [];

        const linkedDepartments: ScopedLinkItem[] = deptIds
            .map((id) => ({ id, name: this.departments.get(id) ?? '' }))
            .filter((d) => d.name !== '');
        const linkedProfessionals: ScopedLinkItem[] = profIds
            .map((id) => ({ id, name: this.professionals.get(id) ?? '' }))
            .filter((p) => p.name !== '');

        const primaryDept = linkedDepartments[0] ?? null;

        const created: ClinicalServiceView = {
            id: crypto.randomUUID(),
            name: data.name,
            category: data.category,
            departmentId: primaryDept?.id ?? null,
            departmentName: primaryDept?.name ?? null,
            departments: linkedDepartments,
            professionals: linkedProfessionals,
            defaultDurationMinutes: data.defaultDurationMinutes ?? null,
            cashPriceCents: data.cashPriceCents,
            installmentPriceCents: data.installmentPriceCents,
            defaultMaterialCostCents: data.defaultMaterialCostCents ?? 0,
            isActive: data.isActive ?? true,
            notes: data.notes ?? null,
            createdAt: now,
            updatedAt: now,
        };
        this.items.set(created.id, created);
        return created;
    }

    async update(
        id: string,
        data: Omit<UpdateClinicalServiceInput, 'expectedUpdatedAt' | 'departmentId'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            updatedById: string;
        },
    ): Promise<ClinicalServiceView | null> {
        const existing = this.items.get(id);
        if (!existing) return null;

        const nextDepartments: ScopedLinkItem[] =
            data.departmentIds !== undefined
                ? data.departmentIds
                      .map((deptId) => ({ id: deptId, name: this.departments.get(deptId) ?? '' }))
                      .filter((d) => d.name !== '')
                : existing.departments;

        const nextProfessionals: ScopedLinkItem[] =
            data.professionalIds !== undefined
                ? data.professionalIds
                      .map((profId) => ({ id: profId, name: this.professionals.get(profId) ?? '' }))
                      .filter((p) => p.name !== '')
                : existing.professionals;

        const primaryDept = nextDepartments[0] ?? null;

        const updated: ClinicalServiceView = {
            ...existing,
            name: data.name ?? existing.name,
            category: data.category ?? existing.category,
            departmentId: primaryDept?.id ?? null,
            departmentName: primaryDept?.name ?? null,
            departments: nextDepartments,
            professionals: nextProfessionals,
            defaultDurationMinutes:
                data.defaultDurationMinutes !== undefined ? data.defaultDurationMinutes : existing.defaultDurationMinutes,
            cashPriceCents: data.cashPriceCents ?? existing.cashPriceCents,
            installmentPriceCents: data.installmentPriceCents ?? existing.installmentPriceCents,
            defaultMaterialCostCents: data.defaultMaterialCostCents ?? existing.defaultMaterialCostCents,
            isActive: data.isActive ?? existing.isActive,
            notes: data.notes !== undefined ? data.notes : existing.notes,
            updatedAt: new Date(existing.updatedAt.getTime() + 1000),
        };

        this.items.set(id, updated);
        return updated;
    }

    async delete(id: string): Promise<void> {
        this.items.delete(id);
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
