import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import type { ExpenseCategoriesService } from './expense-categories.service';
import type { FinancialExpensesService } from './financial-expenses.service';
import type { FinancialPartnersService } from './financial-partners.service';
import type { RecurringExpensesService } from './recurring-expenses.service';
import type {
    CashFlowSummaryQuery,
    ExpenseCategoriesListQuery,
    FinancialExpensesListQuery,
    FinancialPartnersListQuery,
    PartnerOptionsQuery,
    RecurringExpensesListQuery,
} from './expenses.schemas';
import type {
    AddExpensePaymentInput,
    CreateExpenseCategoryInput,
    CreateExpenseInput,
    CreatePartnerInput,
    CreateRecurringExpenseInput,
    UpdateExpenseCategoryInput,
    UpdateExpenseInput,
    UpdatePartnerInput,
    UpdateRecurringExpenseInput,
} from './expenses.types';

export class ExpensesController {
    constructor(
        private readonly partnersService: FinancialPartnersService,
        private readonly categoriesService: ExpenseCategoriesService,
        private readonly expensesService: FinancialExpensesService,
        private readonly recurringService: RecurringExpensesService,
    ) {}

    // -----------------------------------------------------------------------
    // Parceiros financeiros
    // -----------------------------------------------------------------------

    listPartners = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, kind, isActive } = getValidatedQuery<FinancialPartnersListQuery>(req);
        const result = await this.partnersService.list(page, limit, { search, kind, isActive });
        return res.status(200).json(result);
    };

    partnerOptions = async (req: Request, res: Response): Promise<Response> => {
        const { search, kind } = getValidatedQuery<PartnerOptionsQuery>(req);
        const partners = await this.partnersService.options({ search, kind });
        return res.status(200).json({ partners });
    };

    showPartner = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const partner = await this.partnersService.show(id);
        return res.status(200).json({ partner });
    };

    createPartner = async (req: Request, res: Response): Promise<Response> => {
        const partner = await this.partnersService.create(req.body as CreatePartnerInput, req.user.id);
        return res.status(201).json({ partner });
    };

    updatePartner = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const partner = await this.partnersService.update(id, req.body as UpdatePartnerInput, req.user.id);
        return res.status(200).json({ partner });
    };

    deletePartner = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.partnersService.delete(id, req.user.id);
        return res.status(204).send();
    };

    // -----------------------------------------------------------------------
    // Categorias de despesa
    // -----------------------------------------------------------------------

    listCategories = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, isActive } = getValidatedQuery<ExpenseCategoriesListQuery>(req);
        const result = await this.categoriesService.list(page, limit, { search, isActive });
        return res.status(200).json(result);
    };

    categoryOptions = async (req: Request, res: Response): Promise<Response> => {
        const { search, isActive } = req.query as { search?: string; isActive?: string };
        const includeInactive = isActive === 'true' || isActive === '1';
        const categories = await this.categoriesService.options({ search, includeInactive });
        return res.status(200).json({ categories });
    };

    showCategory = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const category = await this.categoriesService.show(id);
        return res.status(200).json({ category });
    };

    createCategory = async (req: Request, res: Response): Promise<Response> => {
        const category = await this.categoriesService.create(req.body as CreateExpenseCategoryInput, req.user.id);
        return res.status(201).json({ category });
    };

    updateCategory = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const category = await this.categoriesService.update(id, req.body as UpdateExpenseCategoryInput, req.user.id);
        return res.status(200).json({ category });
    };

    deleteCategory = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.categoriesService.delete(id, req.user.id);
        return res.status(204).send();
    };

    // -----------------------------------------------------------------------
    // Despesas
    // -----------------------------------------------------------------------

    expenseOptions = async (_req: Request, res: Response): Promise<Response> => {
        const options = await this.expensesService.options();
        return res.status(200).json(options);
    };

    listExpenses = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<FinancialExpensesListQuery>(req);
        const result = await this.expensesService.list({
            page: query.page,
            limit: query.limit,
            search: query.search,
            status: query.status,
            supplierId: query.supplierId,
            categoryId: query.categoryId,
            professionalId: query.professionalId,
            departmentId: query.departmentId,
            origin: query.origin,
            dueFrom: query.dueFrom,
            dueTo: query.dueTo,
            orderBy: query.orderBy,
        });
        return res.status(200).json(result);
    };

    showExpense = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const expense = await this.expensesService.show(id);
        return res.status(200).json({ expense });
    };

    createExpense = async (req: Request, res: Response): Promise<Response> => {
        const expense = await this.expensesService.create(req.body as CreateExpenseInput, req.user.id);
        return res.status(201).json({ expense });
    };

    updateExpense = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const expense = await this.expensesService.update(id, req.body as UpdateExpenseInput, req.user.id);
        return res.status(200).json({ expense });
    };

    deleteExpense = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.expensesService.delete(id, req.user.id);
        return res.status(204).send();
    };

    addExpensePayment = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const expense = await this.expensesService.addPayment(id, req.body as AddExpensePaymentInput, req.user.id);
        return res.status(201).json({ expense });
    };

    removeExpensePayment = async (req: Request, res: Response): Promise<Response> => {
        const { id, paymentId } = req.params as { id: string; paymentId: string };
        const expense = await this.expensesService.removePayment(id, paymentId, req.user.id);
        return res.status(200).json({ expense });
    };

    cancelExpense = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { cancellationReason } = req.body as { cancellationReason?: string | null };
        const expense = await this.expensesService.cancel(id, cancellationReason, req.user.id);
        return res.status(200).json({ expense });
    };

    cashFlowSummary = async (req: Request, res: Response): Promise<Response> => {
        const { startDate, endDate } = getValidatedQuery<CashFlowSummaryQuery>(req);
        const summary = await this.expensesService.cashFlowSummary({ startDate, endDate });
        return res.status(200).json({ summary });
    };

    // -----------------------------------------------------------------------
    // Despesas recorrentes
    // -----------------------------------------------------------------------

    listRecurring = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, isActive, supplierId, categoryId, professionalId, departmentId } = getValidatedQuery<RecurringExpensesListQuery>(req);
        const result = await this.recurringService.list(page, limit, {
            page,
            limit,
            search,
            isActive,
            supplierId,
            categoryId,
            professionalId,
            departmentId,
        });
        return res.status(200).json(result);
    };

    showRecurring = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const recurring = await this.recurringService.show(id);
        return res.status(200).json({ recurring });
    };

    createRecurring = async (req: Request, res: Response): Promise<Response> => {
        const recurring = await this.recurringService.create(req.body as CreateRecurringExpenseInput, req.user.id);
        return res.status(201).json({ recurring });
    };

    updateRecurring = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const recurring = await this.recurringService.update(id, req.body as UpdateRecurringExpenseInput, req.user.id);
        return res.status(200).json({ recurring });
    };

    deleteRecurring = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.recurringService.delete(id, req.user.id);
        return res.status(204).send();
    };

    generateRecurring = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { competenceMonth } = req.body as { competenceMonth: string };
        const result = await this.recurringService.generateForMonth(id, competenceMonth, req.user.id);
        return res.status(200).json({ generation: result });
    };
}
