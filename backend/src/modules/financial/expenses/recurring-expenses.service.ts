import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { getTodayClinicIsoDate } from '@/modules/patients/registration/patients.schemas';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IExpenseCategoriesRepository } from './expense-categories.repository';
import type { IExpenseReferencesRepository } from './expense-references.repository';
import type { IFinancialPartnersRepository } from './financial-partners.repository';
import type { IRecurringExpensesRepository } from './recurring-expenses.repository';
import type {
    CreateRecurringExpenseDTO,
    CreateRecurringExpenseInput,
    RecurringExpenseView,
    RecurringExpensesListFilters,
    RecurringGenerationResult,
    UpdateRecurringExpenseDTO,
    UpdateRecurringExpenseInput,
} from './expenses.types';

const COMPETENCE_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function buildCompetenceDate(yearMonth: string): string {
    return `${yearMonth}-01`;
}

export function buildDueDateForMonth(yearMonth: string, dayOfMonth: number): string {
    const [year, month] = yearMonth.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const day = String(Math.min(Math.max(1, dayOfMonth), lastDay)).padStart(2, '0');
    return `${yearMonth}-${day}`;
}

export function isCompetenceWithinRange(template: Pick<RecurringExpenseView, 'startDate' | 'endDate'>, yearMonth: string): boolean {
    const startMonth = template.startDate.slice(0, 7);
    if (yearMonth < startMonth) return false;
    if (template.endDate && yearMonth > template.endDate.slice(0, 7)) return false;
    return true;
}

export class RecurringExpensesService {
    constructor(
        private readonly recurringRepository: IRecurringExpensesRepository,
        private readonly partnersRepository: Pick<IFinancialPartnersRepository, 'findById'>,
        private readonly categoriesRepository: Pick<IExpenseCategoriesRepository, 'findById'>,
        private readonly referencesRepository: Pick<IExpenseReferencesRepository, 'findDepartmentById' | 'findProfessionalById'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly now: () => Date = () => new Date(),
    ) {}

    private async resolveSupplier(supplierId: string | null | undefined): Promise<string | null> {
        if (!supplierId) return null;
        const partner = await this.partnersRepository.findById(supplierId);
        if (!partner) {
            throw new AppError('Fornecedor informado não foi encontrado.', 400);
        }
        if (partner.kind === 'client') {
            throw new AppError('O parceiro informado é apenas cliente e não pode ser vinculado como fornecedor.', 400);
        }
        return partner.id;
    }

    private async resolveCategory(categoryId: string): Promise<string> {
        const category = await this.categoriesRepository.findById(categoryId);
        if (!category) {
            throw new AppError('Categoria de despesa informada não foi encontrada.', 400);
        }
        return category.id;
    }

    private async resolveProfessional(professionalId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!professionalId) return { id: null, name: null };
        const professional = await this.referencesRepository.findProfessionalById(professionalId);
        if (!professional) {
            throw new AppError('Profissional informado não foi encontrado.', 400);
        }
        if (!professional.isActive) {
            throw new AppError('Profissional informado está inativo.', 400);
        }
        return { id: professional.id, name: professional.name };
    }

    private async resolveDepartment(departmentId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) return { id: null, name: null };
        const department = await this.referencesRepository.findDepartmentById(departmentId);
        if (!department) {
            throw new AppError('Departamento informado não foi encontrado.', 400);
        }
        return { id: department.id, name: department.name };
    }

    private validateBasicFields(data: { description: string; amountCents: number; dayOfMonth: number; startDate: string; endDate?: string | null }): void {
        if (data.description.trim().length < 2) {
            throw new AppError('A descrição deve ter no mínimo 2 caracteres.', 400);
        }
        if (!Number.isInteger(data.amountCents) || data.amountCents <= 0) {
            throw new AppError('O valor mensal deve ser maior que zero.', 400);
        }
        if (!Number.isInteger(data.dayOfMonth) || data.dayOfMonth < 1 || data.dayOfMonth > 31) {
            throw new AppError('O dia do vencimento deve estar entre 1 e 31.', 400);
        }
        if (!isValidCalendarDate(data.startDate)) {
            throw new AppError('A data de início deve estar no formato válido AAAA-MM-DD.', 400);
        }
        if (data.endDate !== undefined && data.endDate !== null) {
            if (!isValidCalendarDate(data.endDate)) {
                throw new AppError('A data de término deve estar no formato válido AAAA-MM-DD.', 400);
            }
            if (data.endDate < data.startDate) {
                throw new AppError('A data de término não pode ser anterior à data de início.', 400);
            }
        }
    }

    async list(page: number, limit: number, filters?: RecurringExpensesListFilters) {
        const { items, total } = await this.recurringRepository.findMany(page, limit, filters);
        return {
            items,
            meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
        };
    }

    async show(id: string): Promise<RecurringExpenseView> {
        const template = await this.recurringRepository.findById(id);
        if (!template) {
            throw new AppError('Despesa recorrente não encontrada em nossa base de dados.', 404);
        }
        return template;
    }

    async create(data: CreateRecurringExpenseInput, actorId: string): Promise<RecurringExpenseView> {
        assertActorId(actorId);
        this.validateBasicFields(data);

        const supplierId = await this.resolveSupplier(data.supplierId);
        const categoryId = await this.resolveCategory(data.categoryId);
        const professional = await this.resolveProfessional(data.professionalId);
        const department = await this.resolveDepartment(data.departmentId);

        const created = await this.recurringRepository.transaction(async (tx) => {
            const dto: CreateRecurringExpenseDTO = {
                description: data.description.trim(),
                supplierId,
                categoryId,
                professionalId: professional.id,
                professionalName: professional.name,
                departmentId: department.id,
                departmentName: department.name,
                amountCents: data.amountCents,
                dayOfMonth: data.dayOfMonth,
                startDate: data.startDate,
                endDate: data.endDate ?? null,
                isActive: data.isActive ?? true,
                notes: data.notes?.trim() || null,
                createdById: actorId,
            };
            const template = await this.recurringRepository.create(dto, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.RECURRING_EXPENSE_CREATED,
                    entityType: 'recurring_expense',
                    entityId: template.id,
                    metadata: {
                        amountCents: template.amountCents,
                        dayOfMonth: template.dayOfMonth,
                        startDate: template.startDate,
                        endDate: template.endDate,
                        isActive: template.isActive,
                    },
                },
                tx,
            );
            return template;
        });

        const currentMonth = getTodayClinicIsoDate(this.now()).slice(0, 7);
        if (created.isActive && isCompetenceWithinRange(created, currentMonth)) {
            await this.generateOccurrence(created, currentMonth, actorId);
        }

        return created;
    }

    async update(id: string, data: UpdateRecurringExpenseInput, actorId: string): Promise<RecurringExpenseView> {
        assertActorId(actorId);

        const existing = await this.recurringRepository.findById(id);
        if (!existing) {
            throw new AppError('Despesa recorrente não encontrada em nossa base de dados.', 404);
        }

        const nextDescription = data.description !== undefined ? data.description.trim() : existing.description;
        const nextAmountCents = data.amountCents ?? existing.amountCents;
        const nextDayOfMonth = data.dayOfMonth ?? existing.dayOfMonth;
        const nextStartDate = data.startDate ?? existing.startDate;
        const nextEndDate = data.endDate !== undefined ? data.endDate : existing.endDate;
        this.validateBasicFields({
            description: nextDescription,
            amountCents: nextAmountCents,
            dayOfMonth: nextDayOfMonth,
            startDate: nextStartDate,
            endDate: nextEndDate,
        });

        const payload: UpdateRecurringExpenseDTO = { updatedById: actorId };
        const changedFields: string[] = [];

        if (nextDescription !== existing.description) {
            payload.description = nextDescription;
            changedFields.push('description');
        }
        if (nextAmountCents !== existing.amountCents) {
            payload.amountCents = nextAmountCents;
            changedFields.push('amountCents');
        }
        if (nextDayOfMonth !== existing.dayOfMonth) {
            payload.dayOfMonth = nextDayOfMonth;
            changedFields.push('dayOfMonth');
        }
        if (nextStartDate !== existing.startDate) {
            payload.startDate = nextStartDate;
            changedFields.push('startDate');
        }
        if (nextEndDate !== existing.endDate) {
            payload.endDate = nextEndDate;
            changedFields.push('endDate');
        }
        if (data.isActive !== undefined && data.isActive !== existing.isActive) {
            payload.isActive = data.isActive;
            changedFields.push('isActive');
        }
        if (data.notes !== undefined) {
            const nextNotes = data.notes?.trim() || null;
            if (nextNotes !== existing.notes) {
                payload.notes = nextNotes;
                changedFields.push('notes');
            }
        }
        if (data.supplierId !== undefined) {
            const supplierId = await this.resolveSupplier(data.supplierId);
            if (supplierId !== existing.supplierId) {
                payload.supplierId = supplierId;
                changedFields.push('supplierId');
            }
        }
        if (data.categoryId !== undefined) {
            const categoryId = await this.resolveCategory(data.categoryId);
            if (categoryId !== existing.categoryId) {
                payload.categoryId = categoryId;
                changedFields.push('categoryId');
            }
        }
        if (data.professionalId !== undefined) {
            const professional = await this.resolveProfessional(data.professionalId);
            if (professional.id !== existing.professionalId || professional.name !== existing.professionalName) {
                payload.professionalId = professional.id;
                payload.professionalName = professional.name;
                changedFields.push('professionalId');
            }
        }
        if (data.departmentId !== undefined) {
            const department = await this.resolveDepartment(data.departmentId);
            if (department.id !== existing.departmentId || department.name !== existing.departmentName) {
                payload.departmentId = department.id;
                payload.departmentName = department.name;
                changedFields.push('departmentId');
            }
        }

        if (changedFields.length === 0) {
            return existing;
        }

        return this.recurringRepository.transaction(async (tx) => {
            const updated = await this.recurringRepository.update(id, payload, tx);
            if (!updated) {
                throw new AppError('Despesa recorrente não encontrada em nossa base de dados.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.RECURRING_EXPENSE_UPDATED,
                    entityType: 'recurring_expense',
                    entityId: id,
                    metadata: { changedFields },
                },
                tx,
            );
            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        const existing = await this.recurringRepository.findById(id);
        if (!existing) {
            throw new AppError('Despesa recorrente não encontrada em nossa base de dados.', 404);
        }

        await this.recurringRepository.transaction(async (tx) => {
            await this.recurringRepository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.RECURRING_EXPENSE_DELETED,
                    entityType: 'recurring_expense',
                    entityId: id,
                    metadata: { description: existing.description },
                },
                tx,
            );
        });
    }

    private async generateOccurrence(template: RecurringExpenseView, yearMonth: string, actorId: string | null): Promise<RecurringGenerationResult> {
        const competenceDate = buildCompetenceDate(yearMonth);
        const dueDate = buildDueDateForMonth(yearMonth, template.dayOfMonth);

        return this.recurringRepository.transaction(async (tx) => {
            const existing = await this.recurringRepository.findOccurrenceByCompetence(template.id, competenceDate);
            if (existing) {
                return {
                    recurringExpenseId: template.id,
                    competenceDate,
                    dueDate,
                    created: false,
                    expenseId: existing.id,
                };
            }

            const created = await this.recurringRepository.createOccurrence(template, { competenceDate, dueDate, createdById: actorId ?? template.createdById }, tx);

            if (!created.created || !created.id) {
                const concurrent = await this.recurringRepository.findOccurrenceByCompetence(template.id, competenceDate);
                return {
                    recurringExpenseId: template.id,
                    competenceDate,
                    dueDate,
                    created: false,
                    expenseId: concurrent?.id,
                };
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.RECURRING_EXPENSE_GENERATED,
                    entityType: 'recurring_expense',
                    entityId: template.id,
                    metadata: {
                        competenceMonth: yearMonth,
                        dueDate,
                        expenseId: created.id,
                        automatic: actorId === null,
                    },
                },
                tx,
            );

            return {
                recurringExpenseId: template.id,
                competenceDate,
                dueDate,
                created: true,
                expenseId: created.id,
            };
        });
    }

    async generateForMonth(id: string, competenceMonth: string, actorId: string): Promise<RecurringGenerationResult> {
        assertActorId(actorId);

        if (!COMPETENCE_MONTH_REGEX.test(competenceMonth)) {
            throw new AppError('Informe a competência no formato AAAA-MM.', 400);
        }

        const template = await this.recurringRepository.findById(id);
        if (!template) {
            throw new AppError('Despesa recorrente não encontrada em nossa base de dados.', 404);
        }

        if (!isCompetenceWithinRange(template, competenceMonth)) {
            throw new AppError('Competência fora da vigência da despesa recorrente.', 400);
        }

        return this.generateOccurrence(template, competenceMonth, actorId);
    }

    async generateCurrentMonthForAll(): Promise<{
        competenceMonth: string;
        processed: number;
        generated: number;
        results: RecurringGenerationResult[];
    }> {
        const competenceMonth = getTodayClinicIsoDate(this.now()).slice(0, 7);
        const templates = await this.recurringRepository.listActive();
        const results: RecurringGenerationResult[] = [];

        for (const template of templates) {
            if (!isCompetenceWithinRange(template, competenceMonth)) {
                continue;
            }
            results.push(await this.generateOccurrence(template, competenceMonth, null));
        }

        return {
            competenceMonth,
            processed: results.length,
            generated: results.filter((result) => result.created).length,
            results,
        };
    }
}
