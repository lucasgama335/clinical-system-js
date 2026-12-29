import { auditLogsService } from '@/common/composition-root';
import {
    expenseCategoriesRepository,
    expenseReferencesRepository,
    financialExpensesRepository,
    financialPartnersRepository,
    recurringExpensesRepository,
} from '@/database/repositories';
import { ExpenseCategoriesService } from './expense-categories.service';
import { ExpensesController } from './expenses.controller';
import { FinancialExpensesService } from './financial-expenses.service';
import { FinancialPartnersService } from './financial-partners.service';
import { RecurringExpensesService } from './recurring-expenses.service';

export const financialPartnersService = new FinancialPartnersService(financialPartnersRepository, auditLogsService);

export const expenseCategoriesService = new ExpenseCategoriesService(expenseCategoriesRepository, auditLogsService);

export const financialExpensesService = new FinancialExpensesService(
    financialExpensesRepository,
    financialPartnersRepository,
    expenseCategoriesRepository,
    expenseReferencesRepository,
    auditLogsService,
);

export const recurringExpensesService = new RecurringExpensesService(
    recurringExpensesRepository,
    financialPartnersRepository,
    expenseCategoriesRepository,
    expenseReferencesRepository,
    auditLogsService,
);

export const expensesController = new ExpensesController(financialPartnersService, expenseCategoriesService, financialExpensesService, recurringExpensesService);
