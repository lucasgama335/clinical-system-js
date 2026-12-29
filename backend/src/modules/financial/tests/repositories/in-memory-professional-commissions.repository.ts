import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import {
    DEFAULT_PROFESSIONAL_COMMISSION_BASE,
    DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
} from '../../domain/professional-commission-defaults';
import type { IProfessionalCommissionsRepository } from '../../repositories/professional-commissions.repository';
import type {
    ClinicalServiceCategory,
    ProfessionalCommissionSummaryView,
    ProfessionalCommissionsListFilters,
    ProfessionalCommissionView,
    UpsertProfessionalCommissionInput,
} from '../../types/financial-settings.types';

export class InMemoryProfessionalCommissionsRepository implements IProfessionalCommissionsRepository {
    public professionals = new Map<string, ProfessionalCommissionSummaryView>();
    public services = new Map<string, { id: string; name: string; category: ClinicalServiceCategory }>();
    public rules = new Map<string, NonNullable<ProfessionalCommissionView['rule']>>();
    public exceptions = new Map<string, ProfessionalCommissionView['serviceExceptions']>();

    private buildView(professional: ProfessionalCommissionSummaryView): ProfessionalCommissionView {
        const persistedRule = this.rules.get(professional.id) ?? null;
        const rule =
            persistedRule ??
            (professional.isActive
                ? {
                      id: `default-${professional.id}`,
                      defaultPercentageBps: DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
                      commissionBase: DEFAULT_PROFESSIONAL_COMMISSION_BASE,
                      updatedAt: new Date(0),
                  }
                : null);

        return {
            professional,
            rule,
            serviceExceptions: this.exceptions.get(professional.id) ?? [],
        };
    }

    async findAll(professionalIdFilter?: string): Promise<ProfessionalCommissionView[]> {
        let rows = Array.from(this.professionals.values());
        if (professionalIdFilter) {
            rows = rows.filter((p) => p.id === professionalIdFilter);
        } else {
            rows = rows.filter((p) => p.isActive || this.rules.has(p.id));
        }

        return rows
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((professional) => this.buildView(professional));
    }

    async findPaginated(
        filters: ProfessionalCommissionsListFilters,
    ): Promise<{ commissions: ProfessionalCommissionView[]; total: number }> {
        let rows = Array.from(this.professionals.values());
        if (filters.professionalId) {
            rows = rows.filter((p) => p.id === filters.professionalId);
        } else {
            rows = rows.filter((p) => p.isActive || this.rules.has(p.id));
        }
        if (filters.search) {
            const needle = filters.search.toLowerCase();
            rows = rows.filter(
                (p) =>
                    p.name.toLowerCase().includes(needle) ||
                    p.email.toLowerCase().includes(needle) ||
                    p.departments.some((d) => d.name.toLowerCase().includes(needle)),
            );
        }

        rows.sort((a, b) => a.name.localeCompare(b.name));
        const total = rows.length;
        const offset = (filters.page - 1) * filters.limit;

        return {
            commissions: rows.slice(offset, offset + filters.limit).map((p) => this.buildView(p)),
            total,
        };
    }

    async findByProfessionalId(professionalId: string): Promise<ProfessionalCommissionView | null> {
        const professional = this.professionals.get(professionalId);
        if (!professional) return null;
        return this.buildView(professional);
    }

    async professionalExists(professionalId: string): Promise<boolean> {
        return this.professionals.has(professionalId);
    }

    async ensureDefaultCommissionRule(professionalId: string): Promise<void> {
        if (this.rules.has(professionalId)) return;
        this.rules.set(professionalId, {
            id: crypto.randomUUID(),
            defaultPercentageBps: DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
            commissionBase: DEFAULT_PROFESSIONAL_COMMISSION_BASE,
            updatedAt: new Date(),
        });
    }

    async checkServicesExist(serviceIds: string[]): Promise<boolean> {
        return serviceIds.every((id) => this.services.has(id));
    }

    async upsert(professionalId: string, data: UpsertProfessionalCommissionInput & { updatedById: string }): Promise<ProfessionalCommissionView> {
        const existingRule = this.rules.get(professionalId);
        this.rules.set(professionalId, {
            id: existingRule?.id ?? crypto.randomUUID(),
            defaultPercentageBps: data.defaultPercentageBps,
            commissionBase: data.commissionBase,
            updatedAt: new Date(),
        });

        const nextExceptions: ProfessionalCommissionView['serviceExceptions'] = data.serviceExceptions.map((exc) => {
            const svc = this.services.get(exc.serviceId)!;
            return {
                id: crypto.randomUUID(),
                serviceId: exc.serviceId,
                serviceName: svc.name,
                serviceCategory: svc.category,
                percentageBps: exc.percentageBps,
            };
        });
        this.exceptions.set(professionalId, nextExceptions);

        return (await this.findByProfessionalId(professionalId))!;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
