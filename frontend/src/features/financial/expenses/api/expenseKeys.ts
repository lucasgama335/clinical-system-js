import type {
    FinancialExpensesListParams,
    FinancialPartnersListParams,
    RecurringExpensesListParams,
} from '../types';

export const expenseKeys = {
    all: ['financial-expenses'] as const,
    partners: () => [...expenseKeys.all, 'partners'] as const,
    partnersLists: () => [...expenseKeys.partners(), 'list'] as const,
    partnersList: (params: FinancialPartnersListParams) =>
        [...expenseKeys.partnersLists(), params] as const,
    partnersOptions: (kind?: string, search?: string) =>
        [...expenseKeys.partners(), 'options', { kind, search }] as const,
    categories: () => [...expenseKeys.all, 'categories'] as const,
    categoriesLists: () => [...expenseKeys.categories(), 'list'] as const,
    categoriesList: (params: {
        page?: number;
        limit?: number;
        search?: string;
        isActive?: boolean;
    }) => [...expenseKeys.categoriesLists(), params] as const,
    categoriesOptions: (includeInactive?: boolean) =>
        [...expenseKeys.categories(), 'options', { includeInactive }] as const,
    options: () => [...expenseKeys.all, 'options'] as const,
    expenses: () => [...expenseKeys.all, 'expenses'] as const,
    expensesLists: () => [...expenseKeys.expenses(), 'list'] as const,
    expensesList: (params: FinancialExpensesListParams) =>
        [...expenseKeys.expensesLists(), params] as const,
    expenseDetail: (id: string) => [...expenseKeys.expenses(), 'detail', id] as const,
    recurring: () => [...expenseKeys.all, 'recurring'] as const,
    recurringLists: () => [...expenseKeys.recurring(), 'list'] as const,
    recurringList: (params: RecurringExpensesListParams) =>
        [...expenseKeys.recurringLists(), params] as const,
    cashFlow: (params: { startDate?: string; endDate?: string }) =>
        [...expenseKeys.all, 'cash-flow', params] as const,
};
