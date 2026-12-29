import crypto from 'node:crypto';
import type { IBudgetContractTemplatesRepository } from '../../budget-contract-templates.repository';
import type {
    BudgetContractTemplateRow,
    BudgetContractTemplatesListFilters,
    BudgetContractTemplateSummaryView,
    BudgetContractTemplateView,
    UpsertBudgetContractTemplateInput,
} from '../../budget-contract-templates.types';

export class InMemoryBudgetContractTemplatesRepository implements IBudgetContractTemplatesRepository {
    public templates = new Map<string, BudgetContractTemplateRow>();

    private toSummary(row: BudgetContractTemplateRow): BudgetContractTemplateSummaryView {
        return {
            id: row.id,
            name: row.name,
            title: row.title,
            allowPatientSignature: row.allowPatientSignature,
            allowProfessionalSignature: row.allowProfessionalSignature,
            isDefault: row.isDefault,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    }

    private toView(row: BudgetContractTemplateRow): BudgetContractTemplateView {
        return { ...this.toSummary(row), content: row.content };
    }

    async findPaginated(filters: BudgetContractTemplatesListFilters): Promise<{
        templates: BudgetContractTemplateSummaryView[];
        total: number;
    }> {
        const needle = filters.search?.toLowerCase();
        const filtered = Array.from(this.templates.values())
            .filter((row) =>
                needle
                    ? row.name.toLowerCase().includes(needle) ||
                      row.title.toLowerCase().includes(needle)
                    : true,
            )
            .sort((a, b) => {
                if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
                return a.name.localeCompare(b.name);
            });
        const offset = (filters.page - 1) * filters.limit;
        return {
            templates: filtered.slice(offset, offset + filters.limit).map((row) => this.toSummary(row)),
            total: filtered.length,
        };
    }

    async findById(id: string): Promise<BudgetContractTemplateView | null> {
        const row = this.templates.get(id);
        return row ? this.toView(row) : null;
    }

    async findByNameInsensitive(name: string, excludeId?: string): Promise<{ id: string; name: string } | null> {
        const needle = name.trim().toLowerCase();
        for (const row of this.templates.values()) {
            if (row.id !== excludeId && row.name.trim().toLowerCase() === needle) {
                return { id: row.id, name: row.name };
            }
        }
        return null;
    }

    async create(data: UpsertBudgetContractTemplateInput & { createdById: string }): Promise<BudgetContractTemplateView> {
        const now = new Date();
        const row: BudgetContractTemplateRow = {
            id: crypto.randomUUID(),
            name: data.name,
            title: data.title,
            content: data.content,
            allowPatientSignature: data.allowPatientSignature,
            allowProfessionalSignature: data.allowProfessionalSignature,
            isDefault: data.isDefault,
            createdById: data.createdById,
            updatedById: data.createdById,
            createdAt: now,
            updatedAt: now,
        };
        this.templates.set(row.id, row);
        return this.toView(row);
    }

    async update(
        id: string,
        data: Partial<UpsertBudgetContractTemplateInput> & { updatedById: string },
    ): Promise<BudgetContractTemplateView | null> {
        const existing = this.templates.get(id);
        if (!existing) return null;
        const updated: BudgetContractTemplateRow = {
            ...existing,
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.content !== undefined ? { content: data.content } : {}),
            ...(data.allowPatientSignature !== undefined
                ? { allowPatientSignature: data.allowPatientSignature }
                : {}),
            ...(data.allowProfessionalSignature !== undefined
                ? { allowProfessionalSignature: data.allowProfessionalSignature }
                : {}),
            ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        this.templates.set(id, updated);
        return this.toView(updated);
    }

    async clearDefault(_db: unknown, excludeId?: string): Promise<void> {
        for (const [id, row] of this.templates) {
            if (id !== excludeId && row.isDefault) {
                this.templates.set(id, { ...row, isDefault: false, updatedAt: new Date() });
            }
        }
    }

    async delete(id: string): Promise<boolean> {
        return this.templates.delete(id);
    }

    async transaction<T>(fn: (tx: never) => Promise<T>): Promise<T> {
        return fn({} as never);
    }
}
