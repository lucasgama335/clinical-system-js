import type { IExpenseCategoriesRepository } from '../expense-categories.repository';
import type { IExpenseReferencesRepository } from '../expense-references.repository';
import type { IFinancialExpensesRepository, CashFlowAggregate } from '../financial-expenses.repository';
import type { IFinancialPartnersRepository } from '../financial-partners.repository';
import type { IRecurringExpensesRepository } from '../recurring-expenses.repository';
import type {
    AddExpensePaymentDTO,
    CancelExpenseDTO,
    CashFlowPeriod,
    CategoryOptionsFilters,
    CreateExpenseCategoryInput,
    CreateExpenseDTO,
    CreatePartnerInput,
    CreateRecurringExpenseDTO,
    ExpenseCategory,
    ExpensePaymentView as PaymentView,
    FinancialExpenseView,
    FinancialExpensesListFilters,
    FinancialExpensesListResult,
    FinancialExpenseStatus,
    FinancialPartner,
    PartnerOption,
    PartnerOptionsFilters,
    PartnersListFilters,
    RecurringExpenseView,
    RecurringExpensesListFilters,
    UpdateExpenseCategoryInput,
    UpdateExpenseDTO,
    UpdatePartnerInput,
    UpdateRecurringExpenseDTO,
} from '../expenses.types';

export class InMemoryFinancialPartnersRepository implements IFinancialPartnersRepository {
    public items: FinancialPartner[] = [];
    public referencedIds = new Set<string>();
    private sequence = 0;

    async findMany(page: number, limit: number, filters?: PartnersListFilters) {
        let filtered = [...this.items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((item) => item.name.toLowerCase().includes(term) || (item.document ?? '').includes(term) || (item.email ?? '').toLowerCase().includes(term));
        }
        if (filters?.kind) {
            filtered = filtered.filter((item) => (filters.kind === 'both' ? item.kind === 'both' : item.kind === filters.kind || item.kind === 'both'));
        }
        if (filters?.isActive !== undefined) {
            filtered = filtered.filter((item) => item.isActive === filters.isActive);
        }
        const start = (page - 1) * limit;
        return { partners: filtered.slice(start, start + limit), total: filtered.length };
    }

    async findById(id: string) {
        return this.items.find((item) => item.id === id) ?? null;
    }

    async findByDocument(document: string, excludeId?: string) {
        return this.items.find((item) => item.document === document && item.id !== excludeId) ?? null;
    }

    async listOptions(filters?: PartnerOptionsFilters): Promise<PartnerOption[]> {
        return this.items
            .filter((item) => item.isActive)
            .filter((item) => {
                if (!filters?.kind || filters.kind === 'all') return true;
                return filters.kind === 'client' ? item.kind === 'client' || item.kind === 'both' : item.kind === 'supplier' || item.kind === 'both';
            })
            .filter((item) => {
                if (!filters?.search) return true;
                const term = filters.search.toLowerCase();
                return item.name.toLowerCase().includes(term) || (item.document ?? '').includes(term);
            })
            .map((item) => ({ id: item.id, name: item.name, kind: item.kind, document: item.document }));
    }

    async isReferenced(id: string) {
        return this.referencedIds.has(id);
    }

    async create(data: CreatePartnerInput & { createdById: string }): Promise<FinancialPartner> {
        const now = new Date(2026, 11, 29);
        const created: FinancialPartner = {
            id: `partner-${++this.sequence}`,
            kind: data.kind ?? 'supplier',
            personType: data.personType ?? 'company',
            name: data.name,
            document: data.document ?? null,
            email: data.email ?? null,
            phone: data.phone ?? null,
            notes: data.notes ?? null,
            isActive: data.isActive ?? true,
            createdById: data.createdById,
            updatedById: null,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(created);
        return created;
    }

    async update(id: string, data: UpdatePartnerInput & { updatedById: string }): Promise<FinancialPartner | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        const current = this.items[index]!;
        const updated: FinancialPartner = {
            ...current,
            ...(data.kind !== undefined ? { kind: data.kind } : {}),
            ...(data.personType !== undefined ? { personType: data.personType } : {}),
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.document !== undefined ? { document: data.document } : {}),
            ...(data.email !== undefined ? { email: data.email } : {}),
            ...(data.phone !== undefined ? { phone: data.phone } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return updated;
    }

    async delete(id: string) {
        this.items = this.items.filter((item) => item.id !== id);
    }

    async transaction<T>(fn: (db: never) => Promise<T>): Promise<T> {
        return fn(this as never);
    }
}

export class InMemoryExpenseCategoriesRepository implements IExpenseCategoriesRepository {
    public items: ExpenseCategory[] = [];
    public referencedIds = new Set<string>();
    private sequence = 0;

    async findMany(page: number, limit: number, filters?: { search?: string; isActive?: boolean }) {
        let filtered = [...this.items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((item) => item.name.toLowerCase().includes(term));
        }
        if (filters?.isActive !== undefined) {
            filtered = filtered.filter((item) => item.isActive === filters.isActive);
        }
        const start = (page - 1) * limit;
        return { categories: filtered.slice(start, start + limit), total: filtered.length };
    }

    async findById(id: string) {
        return this.items.find((item) => item.id === id) ?? null;
    }

    async findByName(name: string, excludeId?: string) {
        return this.items.find((item) => item.name.toLowerCase() === name.toLowerCase() && item.id !== excludeId) ?? null;
    }

    async listOptions(filters?: CategoryOptionsFilters) {
        return this.items.filter((item) => {
            if (!filters?.includeInactive && !item.isActive) return false;
            if (filters?.search && !item.name.toLowerCase().includes(filters.search.toLowerCase())) return false;
            return true;
        });
    }

    async isReferenced(id: string) {
        return this.referencedIds.has(id);
    }

    async create(data: CreateExpenseCategoryInput & { createdById: string }): Promise<ExpenseCategory> {
        const now = new Date(2026, 11, 29);
        const created: ExpenseCategory = {
            id: `category-${++this.sequence}`,
            name: data.name,
            description: data.description ?? null,
            isActive: data.isActive ?? true,
            createdById: data.createdById,
            updatedById: null,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(created);
        return created;
    }

    async update(id: string, data: UpdateExpenseCategoryInput & { updatedById: string }): Promise<ExpenseCategory | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        const current = this.items[index]!;
        const updated: ExpenseCategory = {
            ...current,
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return updated;
    }

    async delete(id: string) {
        this.items = this.items.filter((item) => item.id !== id);
    }

    async transaction<T>(fn: (db: never) => Promise<T>): Promise<T> {
        return fn(this as never);
    }
}

export class InMemoryExpenseReferencesRepository implements IExpenseReferencesRepository {
    public departments = new Map<string, string>();
    public professionals = new Map<string, { name: string; isActive: boolean }>();
    public paymentMethods = new Map<string, { name: string; isActive: boolean }>();

    async listActiveDepartments() {
        return [...this.departments.entries()].map(([id, name]) => ({ id, name }));
    }

    async listActiveProfessionals() {
        return [...this.professionals.entries()].filter(([, value]) => value.isActive).map(([id, value]) => ({ id, name: value.name }));
    }

    async listActivePaymentMethods() {
        return [...this.paymentMethods.entries()].filter(([, value]) => value.isActive).map(([id, value]) => ({ id, name: value.name }));
    }

    async findDepartmentById(id: string) {
        const name = this.departments.get(id);
        return name ? { id, name } : null;
    }

    async findProfessionalById(id: string) {
        const value = this.professionals.get(id);
        return value ? { id, name: value.name, isActive: value.isActive } : null;
    }

    async findPaymentMethodById(id: string) {
        const value = this.paymentMethods.get(id);
        return value ? { id, name: value.name, isActive: value.isActive } : null;
    }

    async listOptions() {
        return {
            departments: await this.listActiveDepartments(),
            professionals: await this.listActiveProfessionals(),
            paymentMethods: await this.listActivePaymentMethods(),
        };
    }
}

export class InMemoryFinancialExpensesRepository implements IFinancialExpensesRepository {
    public items: FinancialExpenseView[] = [];
    public payments = new Map<string, PaymentView[]>();
    public aggregate: CashFlowAggregate = {
        incomeReceivedCents: 0,
        expensesPaidCents: 0,
        openPayablesCents: 0,
        overduePayablesCents: 0,
        activeRecurringMonthlyCents: 0,
    };
    public todayIso = '2026-12-29';
    private sequence = 0;

    private withPayments(expense: FinancialExpenseView): FinancialExpenseView {
        return {
            ...expense,
            payments: [...(this.payments.get(expense.id) ?? [])],
        };
    }

    private withoutPayments(expense: FinancialExpenseView): FinancialExpenseView {
        const { payments: _payments, ...rest } = this.withPayments(expense);
        return {
            ...rest,
            remainingCents: Math.max(0, rest.amountCents - rest.paidTotalCents),
            isOverdue: (rest.status === 'pending' || rest.status === 'partial') && rest.dueDate < this.todayIso,
        };
    }

    async findMany(filters: FinancialExpensesListFilters, todayIso: string): Promise<FinancialExpensesListResult> {
        let filtered = [...this.items].reverse();
        if (filters.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((item) => item.description.toLowerCase().includes(term) || (item.supplierName ?? '').toLowerCase().includes(term));
        }
        if (filters.status === 'open') {
            filtered = filtered.filter((item) => item.status === 'pending' || item.status === 'partial');
        } else if (filters.status === 'overdue') {
            filtered = filtered.filter((item) => (item.status === 'pending' || item.status === 'partial') && item.dueDate < todayIso);
        } else if (filters.status) {
            filtered = filtered.filter((item) => item.status === filters.status);
        }
        if (filters.supplierId) filtered = filtered.filter((item) => item.supplierId === filters.supplierId);
        if (filters.categoryId) filtered = filtered.filter((item) => item.categoryId === filters.categoryId);
        if (filters.professionalId) filtered = filtered.filter((item) => item.professionalId === filters.professionalId);
        if (filters.departmentId) filtered = filtered.filter((item) => item.departmentId === filters.departmentId);
        if (filters.origin) filtered = filtered.filter((item) => item.origin === filters.origin);
        if (filters.dueFrom) filtered = filtered.filter((item) => item.dueDate >= filters.dueFrom!);
        if (filters.dueTo) filtered = filtered.filter((item) => item.dueDate <= filters.dueTo!);

        if (filters.orderBy === 'due_asc') {
            filtered.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        } else if (filters.orderBy === 'due_desc') {
            filtered.sort((a, b) => b.dueDate.localeCompare(a.dueDate));
        }

        const summary = {
            totalCount: filtered.length,
            totalAmountCents: filtered.reduce((sum, item) => sum + item.amountCents, 0),
            openCount: filtered.filter((item) => item.status === 'pending' || item.status === 'partial').length,
            openTotalCents: filtered
                .filter((item) => item.status === 'pending' || item.status === 'partial')
                .reduce((sum, item) => sum + (item.amountCents - item.paidTotalCents), 0),
            overdueCount: filtered.filter((item) => (item.status === 'pending' || item.status === 'partial') && item.dueDate < todayIso).length,
            overdueTotalCents: filtered
                .filter((item) => (item.status === 'pending' || item.status === 'partial') && item.dueDate < todayIso)
                .reduce((sum, item) => sum + (item.amountCents - item.paidTotalCents), 0),
            paidTotalCents: filtered.reduce((sum, item) => sum + item.paidTotalCents, 0),
        };

        const start = (filters.page - 1) * filters.limit;
        return {
            expenses: filtered.slice(start, start + filters.limit).map((item) => this.withoutPayments(item)),
            summary,
            total: filtered.length,
        };
    }

    async findById(id: string): Promise<FinancialExpenseView | null> {
        const item = this.items.find((expense) => expense.id === id);
        if (!item) return null;
        const withPayments = this.withPayments(item);
        return {
            ...withPayments,
            remainingCents: Math.max(0, item.amountCents - item.paidTotalCents),
            isOverdue: (item.status === 'pending' || item.status === 'partial') && item.dueDate < this.todayIso,
        };
    }

    async findByIdForUpdate(id: string): Promise<FinancialExpenseView | null> {
        return this.findById(id);
    }

    async create(data: CreateExpenseDTO): Promise<FinancialExpenseView> {
        const now = new Date(2026, 11, 29);
        const created: FinancialExpenseView = {
            id: `expense-${++this.sequence}`,
            description: data.description,
            supplierId: data.supplierId,
            categoryId: data.categoryId,
            professionalId: data.professionalId,
            professionalName: data.professionalName,
            departmentId: data.departmentId,
            departmentName: data.departmentName,
            amountCents: data.amountCents,
            paidTotalCents: 0,
            status: 'pending',
            origin: 'one_off',
            dueDate: data.dueDate,
            competenceDate: null,
            recurringExpenseId: null,
            notes: data.notes,
            cancelledAt: null,
            cancelledById: null,
            cancellationReason: null,
            createdById: data.createdById,
            updatedById: null,
            createdAt: now,
            updatedAt: now,
            supplierName: data.supplierId ? `Fornecedor ${data.supplierId}` : null,
            categoryName: data.categoryId,
            remainingCents: data.amountCents,
            isOverdue: data.dueDate < this.todayIso,
        };
        this.items.push(created);
        return this.withPayments(created);
    }

    async update(id: string, data: UpdateExpenseDTO): Promise<FinancialExpenseView | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        const current = this.items[index]!;
        const updated: FinancialExpenseView = {
            ...current,
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.supplierId !== undefined ? { supplierId: data.supplierId } : {}),
            ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
            ...(data.professionalId !== undefined ? { professionalId: data.professionalId } : {}),
            ...(data.professionalName !== undefined ? { professionalName: data.professionalName } : {}),
            ...(data.departmentId !== undefined ? { departmentId: data.departmentId } : {}),
            ...(data.departmentName !== undefined ? { departmentName: data.departmentName } : {}),
            ...(data.amountCents !== undefined ? { amountCents: data.amountCents } : {}),
            ...(data.paidTotalCents !== undefined ? { paidTotalCents: data.paidTotalCents } : {}),
            ...(data.status !== undefined ? { status: data.status } : {}),
            ...(data.dueDate !== undefined ? { dueDate: data.dueDate } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return this.findById(id);
    }

    async delete(id: string) {
        this.items = this.items.filter((item) => item.id !== id);
        this.payments.delete(id);
    }

    async addPayment(data: AddExpensePaymentDTO): Promise<PaymentView> {
        const payment: PaymentView = {
            id: `payment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            expenseId: data.expenseId,
            amountCents: data.amountCents,
            paidAt: data.paidAt,
            paymentMethodId: data.paymentMethodId,
            paymentMethodName: data.paymentMethodName,
            notes: data.notes,
            createdById: data.createdById,
            createdAt: new Date(),
        };
        const list = this.payments.get(data.expenseId) ?? [];
        list.push(payment);
        this.payments.set(data.expenseId, list);
        return payment;
    }

    async findPaymentById(expenseId: string, paymentId: string): Promise<PaymentView | null> {
        return this.payments.get(expenseId)?.find((payment) => payment.id === paymentId) ?? null;
    }

    async removePayment(expenseId: string, paymentId: string): Promise<boolean> {
        const list = this.payments.get(expenseId) ?? [];
        const next = list.filter((payment) => payment.id !== paymentId);
        if (next.length === list.length) return false;
        this.payments.set(expenseId, next);
        return true;
    }

    async syncPaymentSummary(expenseId: string, actorId: string): Promise<FinancialExpenseView | null> {
        const index = this.items.findIndex((item) => item.id === expenseId);
        if (index === -1) return null;
        const current = this.items[index]!;
        const paidTotalCents = (this.payments.get(expenseId) ?? []).reduce((sum, payment) => sum + payment.amountCents, 0);
        let status: FinancialExpenseStatus = 'pending';
        if (paidTotalCents >= current.amountCents) status = 'paid';
        else if (paidTotalCents > 0) status = 'partial';
        this.items[index] = {
            ...current,
            paidTotalCents,
            status: current.status === 'cancelled' ? 'cancelled' : status,
            updatedById: actorId,
            updatedAt: new Date(),
        };
        return this.findById(expenseId);
    }

    async cancel(id: string, data: CancelExpenseDTO): Promise<FinancialExpenseView | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        this.items[index] = {
            ...this.items[index]!,
            status: 'cancelled',
            cancelledAt: data.cancelledAt,
            cancelledById: data.cancelledById,
            cancellationReason: data.cancellationReason,
            updatedById: data.cancelledById,
            updatedAt: new Date(),
        };
        return this.findById(id);
    }

    async getCashFlowAggregate(_period: CashFlowPeriod, _todayIso: string): Promise<CashFlowAggregate> {
        return this.aggregate;
    }

    async transaction<T>(fn: (db: never) => Promise<T>): Promise<T> {
        return fn(this as never);
    }
}

export class InMemoryRecurringExpensesRepository implements IRecurringExpensesRepository {
    public items: RecurringExpenseView[] = [];
    public occurrences = new Map<string, string>();
    private sequence = 0;
    private occurrenceSequence = 0;

    async findMany(page: number, limit: number, filters?: RecurringExpensesListFilters) {
        let filtered = [...this.items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((item) => item.description.toLowerCase().includes(term) || (item.supplierName ?? '').toLowerCase().includes(term));
        }
        if (filters?.isActive !== undefined) filtered = filtered.filter((item) => item.isActive === filters.isActive);
        if (filters?.supplierId) filtered = filtered.filter((item) => item.supplierId === filters.supplierId);
        if (filters?.categoryId) filtered = filtered.filter((item) => item.categoryId === filters.categoryId);
        if (filters?.professionalId) filtered = filtered.filter((item) => item.professionalId === filters.professionalId);
        if (filters?.departmentId) filtered = filtered.filter((item) => item.departmentId === filters.departmentId);
        const start = (page - 1) * limit;
        return { items: filtered.slice(start, start + limit), total: filtered.length };
    }

    async findById(id: string) {
        return this.items.find((item) => item.id === id) ?? null;
    }

    async listActive() {
        return this.items.filter((item) => item.isActive);
    }

    async findOccurrenceByCompetence(recurringExpenseId: string, competenceDate: string) {
        const expenseId = this.occurrences.get(`${recurringExpenseId}|${competenceDate}`);
        return expenseId ? { id: expenseId } : null;
    }

    async createOccurrence(recurring: RecurringExpenseView, data: { competenceDate: string; dueDate: string }): Promise<{ created: boolean; id?: string }> {
        const key = `${recurring.id}|${data.competenceDate}`;
        if (this.occurrences.has(key)) {
            return { created: false };
        }
        const id = `generated-${++this.occurrenceSequence}`;
        this.occurrences.set(key, id);
        return { created: true, id };
    }

    async create(data: CreateRecurringExpenseDTO): Promise<RecurringExpenseView> {
        const now = new Date(2026, 11, 29);
        const created: RecurringExpenseView = {
            id: `recurring-${++this.sequence}`,
            description: data.description,
            supplierId: data.supplierId,
            categoryId: data.categoryId,
            professionalId: data.professionalId,
            professionalName: data.professionalName,
            departmentId: data.departmentId,
            departmentName: data.departmentName,
            amountCents: data.amountCents,
            dayOfMonth: data.dayOfMonth,
            startDate: data.startDate,
            endDate: data.endDate,
            isActive: data.isActive,
            notes: data.notes,
            createdById: data.createdById,
            updatedById: null,
            createdAt: now,
            updatedAt: now,
            supplierName: data.supplierId ? `Fornecedor ${data.supplierId}` : null,
            categoryName: data.categoryId,
        };
        this.items.push(created);
        return created;
    }

    async update(id: string, data: UpdateRecurringExpenseDTO): Promise<RecurringExpenseView | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) return null;
        const current = this.items[index]!;
        const updated: RecurringExpenseView = {
            ...current,
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.supplierId !== undefined ? { supplierId: data.supplierId } : {}),
            ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
            ...(data.professionalId !== undefined ? { professionalId: data.professionalId } : {}),
            ...(data.professionalName !== undefined ? { professionalName: data.professionalName } : {}),
            ...(data.departmentId !== undefined ? { departmentId: data.departmentId } : {}),
            ...(data.departmentName !== undefined ? { departmentName: data.departmentName } : {}),
            ...(data.amountCents !== undefined ? { amountCents: data.amountCents } : {}),
            ...(data.dayOfMonth !== undefined ? { dayOfMonth: data.dayOfMonth } : {}),
            ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
            ...(data.endDate !== undefined ? { endDate: data.endDate } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        this.items[index] = updated;
        return updated;
    }

    async delete(id: string) {
        this.items = this.items.filter((item) => item.id !== id);
    }

    async transaction<T>(fn: (db: never) => Promise<T>): Promise<T> {
        return fn(this as never);
    }
}
