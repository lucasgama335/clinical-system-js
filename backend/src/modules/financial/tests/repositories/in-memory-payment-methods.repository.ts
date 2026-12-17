import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type { IPaymentMethodsRepository, PersistPaymentMethodData } from '../../repositories/payment-methods.repository';
import type {
    PaymentMethodView,
    PaymentMethodsListFilters,
    ScopedLinkItem,
} from '../../types/financial-settings.types';

export class InMemoryPaymentMethodsRepository implements IPaymentMethodsRepository {
    public items = new Map<string, PaymentMethodView>();
    public departments = new Map<string, string>();
    public professionals = new Map<string, string>();
    public userDepartments = new Map<string, string[]>();

    async findMany(filters: PaymentMethodsListFilters = {}): Promise<PaymentMethodView[]> {
        let rows = Array.from(this.items.values());
        if (filters.isActive !== undefined) {
            rows = rows.filter((item) => item.isActive === filters.isActive);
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
        return rows.sort((a, b) => a.name.localeCompare(b.name));
    }

    async findById(id: string): Promise<PaymentMethodView | null> {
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

    async departmentsExist(departmentIds: string[]): Promise<boolean> {
        return departmentIds.every((id) => this.departments.has(id));
    }

    async professionalsExist(professionalIds: string[]): Promise<boolean> {
        return professionalIds.every((id) => this.professionals.has(id));
    }

    async create(
        data: Omit<PersistPaymentMethodData, 'departmentIds' | 'professionalIds'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            createdById: string;
        },
    ): Promise<PaymentMethodView> {
        const now = new Date();
        const deptIds = data.departmentIds ?? [];
        const profIds = data.professionalIds ?? [];

        const linkedDepartments: ScopedLinkItem[] = deptIds
            .map((id) => ({ id, name: this.departments.get(id) ?? '' }))
            .filter((d) => d.name !== '');
        const linkedProfessionals: ScopedLinkItem[] = profIds
            .map((id) => ({ id, name: this.professionals.get(id) ?? '' }))
            .filter((p) => p.name !== '');

        const created: PaymentMethodView = {
            id: crypto.randomUUID(),
            name: data.name,
            pricingMode: data.pricingMode,
            supportsInstallments: data.supportsInstallments,
            maxInstallments: data.maxInstallments,
            defaultFeeBps: data.defaultFeeBps,
            isActive: data.isActive,
            fees: data.fees.map((f) => ({ ...f })),
            departments: linkedDepartments,
            professionals: linkedProfessionals,
            createdAt: now,
            updatedAt: now,
        };
        this.items.set(created.id, created);
        return created;
    }

    async update(
        id: string,
        data: Omit<PersistPaymentMethodData, 'departmentIds' | 'professionalIds'> & {
            departmentIds?: string[];
            professionalIds?: string[];
            updatedById: string;
        },
    ): Promise<PaymentMethodView | null> {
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

        const updated: PaymentMethodView = {
            ...existing,
            name: data.name,
            pricingMode: data.pricingMode,
            supportsInstallments: data.supportsInstallments,
            maxInstallments: data.maxInstallments,
            defaultFeeBps: data.defaultFeeBps,
            isActive: data.isActive,
            fees: data.fees.map((f) => ({ ...f })),
            departments: nextDepartments,
            professionals: nextProfessionals,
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
