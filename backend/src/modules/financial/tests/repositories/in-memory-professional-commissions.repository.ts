import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type { IProfessionalCommissionsRepository } from '../../repositories/professional-commissions.repository';
import type {
    ClinicalServiceCategory,
    ProfessionalCommissionSummaryView,
    ProfessionalCommissionView,
    UpsertProfessionalCommissionInput,
} from '../../types/financial-settings.types';

export class InMemoryProfessionalCommissionsRepository implements IProfessionalCommissionsRepository {
    public professionals = new Map<string, ProfessionalCommissionSummaryView>();
    public services = new Map<string, { id: string; name: string; category: ClinicalServiceCategory }>();
    public rules = new Map<string, NonNullable<ProfessionalCommissionView['rule']>>();
    public exceptions = new Map<string, ProfessionalCommissionView['serviceExceptions']>();

    async findAll(professionalIdFilter?: string): Promise<ProfessionalCommissionView[]> {
        let rows = Array.from(this.professionals.values());
        if (professionalIdFilter) {
            rows = rows.filter((p) => p.id === professionalIdFilter);
        } else {
            rows = rows.filter((p) => p.isActive || this.rules.has(p.id));
        }

        return rows
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((professional) => ({
                professional,
                rule: this.rules.get(professional.id) ?? null,
                serviceExceptions: this.exceptions.get(professional.id) ?? [],
            }));
    }

    async findByProfessionalId(professionalId: string): Promise<ProfessionalCommissionView | null> {
        const professional = this.professionals.get(professionalId);
        if (!professional) return null;
        return {
            professional,
            rule: this.rules.get(professionalId) ?? null,
            serviceExceptions: this.exceptions.get(professionalId) ?? [],
        };
    }

    async professionalExists(professionalId: string): Promise<boolean> {
        return this.professionals.has(professionalId);
    }

    async checkServicesExist(serviceIds: string[]): Promise<boolean> {
        return serviceIds.every((id) => this.services.has(id));
    }

    async upsert(
        professionalId: string,
        data: UpsertProfessionalCommissionInput & { updatedById: string },
    ): Promise<ProfessionalCommissionView> {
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
