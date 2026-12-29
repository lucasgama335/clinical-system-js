import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpenseCategoriesService } from '../expense-categories.service';
import { FinancialExpensesService } from '../financial-expenses.service';
import { FinancialPartnersService } from '../financial-partners.service';
import { RecurringExpensesService } from '../recurring-expenses.service';
import { runRecurringExpensesGeneration } from '../recurring-expenses.job';
import {
    InMemoryExpenseCategoriesRepository,
    InMemoryExpenseReferencesRepository,
    InMemoryFinancialExpensesRepository,
    InMemoryFinancialPartnersRepository,
    InMemoryRecurringExpensesRepository,
} from './in-memory-expenses.repositories';

const ACTOR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SUPPLIER_ID = 'partner-1';
const CLIENT_ID = 'partner-2';
const CATEGORY_ID = 'category-1';
const PROFESSIONAL_ID = 'professional-1';
const INACTIVE_PROFESSIONAL_ID = 'professional-inactive';
const DEPARTMENT_ID = 'department-1';
const PAYMENT_METHOD_ID = 'payment-1';
const INACTIVE_PAYMENT_METHOD_ID = 'payment-inactive';

const NOW = () => new Date('2026-12-29T12:00:00.000Z');

describe('[UNIT TEST]: Módulo Financeiro - Despesas, Parceiros, Categorias e Recorrências', () => {
    let partnersRepo: InMemoryFinancialPartnersRepository;
    let categoriesRepo: InMemoryExpenseCategoriesRepository;
    let referencesRepo: InMemoryExpenseReferencesRepository;
    let expensesRepo: InMemoryFinancialExpensesRepository;
    let recurringRepo: InMemoryRecurringExpensesRepository;
    let auditLogger: IAuditLogger;
    let partnersService: FinancialPartnersService;
    let categoriesService: ExpenseCategoriesService;
    let expensesService: FinancialExpensesService;
    let recurringService: RecurringExpensesService;

    beforeEach(async () => {
        partnersRepo = new InMemoryFinancialPartnersRepository();
        categoriesRepo = new InMemoryExpenseCategoriesRepository();
        referencesRepo = new InMemoryExpenseReferencesRepository();
        expensesRepo = new InMemoryFinancialExpensesRepository();
        recurringRepo = new InMemoryRecurringExpensesRepository();
        auditLogger = {
            record: vi.fn(async () => undefined),
            recordBestEffort: vi.fn(async () => undefined),
        };

        await partnersRepo.create({ kind: 'supplier', personType: 'company', name: 'Fornecedor Alpha', document: '11222333000181', createdById: ACTOR_ID });
        await partnersRepo.create({ kind: 'client', personType: 'individual', name: 'Cliente Beta', createdById: ACTOR_ID });
        await categoriesRepo.create({ name: 'Energia', createdById: ACTOR_ID });
        referencesRepo.departments.set(DEPARTMENT_ID, 'Recepção');
        referencesRepo.professionals.set(PROFESSIONAL_ID, { name: 'Dra. Ana Cardoso', isActive: true });
        referencesRepo.professionals.set(INACTIVE_PROFESSIONAL_ID, { name: 'Dr. Inativo', isActive: false });
        referencesRepo.paymentMethods.set(PAYMENT_METHOD_ID, { name: 'Pix', isActive: true });
        referencesRepo.paymentMethods.set(INACTIVE_PAYMENT_METHOD_ID, { name: 'Boleto antigo', isActive: false });

        partnersService = new FinancialPartnersService(partnersRepo, auditLogger);
        categoriesService = new ExpenseCategoriesService(categoriesRepo, auditLogger);
        expensesService = new FinancialExpensesService(expensesRepo, partnersRepo, categoriesRepo, referencesRepo, auditLogger, NOW);
        recurringService = new RecurringExpensesService(recurringRepo, partnersRepo, categoriesRepo, referencesRepo, auditLogger, NOW);
    });

    describe('[partners]: cadastro de clientes e fornecedores', () => {
        it('cria parceiro normalizando documento e registra auditoria', async () => {
            const created = await partnersService.create(
                {
                    kind: 'both',
                    personType: 'individual',
                    name: '  Maria Fornecedora  ',
                    document: '529.982.247-25',
                    email: 'MARIA@TESTE.LOCAL',
                },
                ACTOR_ID,
            );

            expect(created.name).toBe('Maria Fornecedora');
            expect(created.document).toBe('52998224725');
            expect(created.email).toBe('maria@teste.local');
            expect(created.kind).toBe('both');
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({ action: 'financial_partner.created', entityType: 'financial_partner', entityId: created.id }),
                expect.anything(),
            );
        });

        it('rejeita CPF/CNPJ inválido e documento duplicado', async () => {
            await expect(partnersService.create({ personType: 'individual', name: 'Pessoa', document: '11111111111' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Informe um CPF válido.',
            });
            await expect(partnersService.create({ personType: 'company', name: 'Empresa', document: '123' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Informe um CNPJ válido.',
            });
            await expect(partnersService.create({ name: 'Duplicado', document: '11.222.333/0001-81' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });
        });

        it('bloqueia exclusão de parceiro referenciado e permite excluir sem vínculo', async () => {
            partnersRepo.referencedIds.add(SUPPLIER_ID);
            await expect(partnersService.delete(SUPPLIER_ID, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: expect.stringContaining('Inative-o'),
            });

            await partnersService.delete(CLIENT_ID, ACTOR_ID);
            await expect(partnersService.show(CLIENT_ID)).rejects.toMatchObject({ statusCode: 404 });
        });

        it('lista opções apenas de ativos e valida atualização', async () => {
            const supplierOptions = await partnersService.options({ kind: 'supplier' });
            expect(supplierOptions.map((item) => item.id)).toEqual([SUPPLIER_ID]);

            const updated = await partnersService.update(SUPPLIER_ID, { isActive: false }, ACTOR_ID);
            expect(updated.isActive).toBe(false);
            expect(await partnersService.options({ kind: 'supplier' })).toHaveLength(0);
        });
    });

    describe('[categories]: categorias de despesa', () => {
        it('cria, impede duplicidade e bloqueia exclusão em uso', async () => {
            const created = await categoriesService.create({ name: '  Aluguel  ', description: ' Imóvel ' }, ACTOR_ID);
            expect(created.name).toBe('Aluguel');
            expect(created.description).toBe('Imóvel');
            await expect(categoriesService.create({ name: 'aluGUEL' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });

            categoriesRepo.referencedIds.add(created.id);
            await expect(categoriesService.delete(created.id, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });

            const updated = await categoriesService.update(created.id, { isActive: false }, ACTOR_ID);
            expect(updated.isActive).toBe(false);
        });
    });

    describe('[expenses]: despesas, pagamentos e regras', () => {
        it('cria despesa vinculada a fornecedor, profissional e departamento com snapshots', async () => {
            const expense = await expensesService.create(
                {
                    description: '  Energia dezembro  ',
                    supplierId: SUPPLIER_ID,
                    categoryId: CATEGORY_ID,
                    professionalId: PROFESSIONAL_ID,
                    departmentId: DEPARTMENT_ID,
                    amountCents: 45000,
                    dueDate: '2027-01-10',
                    notes: '  Conta mensal  ',
                },
                ACTOR_ID,
            );

            expect(expense.description).toBe('Energia dezembro');
            expect(expense.supplierId).toBe(SUPPLIER_ID);
            expect(expense.categoryId).toBe(CATEGORY_ID);
            expect(expense.professionalId).toBe(PROFESSIONAL_ID);
            expect(expense.professionalName).toBe('Dra. Ana Cardoso');
            expect(expense.departmentId).toBe(DEPARTMENT_ID);
            expect(expense.departmentName).toBe('Recepção');
            expect(expense.notes).toBe('Conta mensal');
            expect(expense.status).toBe('pending');
            expect(expense.paidTotalCents).toBe(0);
            expect(expense.isOverdue).toBe(false);
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: 'financial_expense.created',
                    entityType: 'financial_expense',
                    metadata: expect.objectContaining({
                        professionalId: PROFESSIONAL_ID,
                        departmentId: DEPARTMENT_ID,
                    }),
                }),
                expect.anything(),
            );
        });

        it('valida referências: cliente como fornecedor, profissional inativo e categoria inexistente', async () => {
            const base = {
                description: 'Despesa',
                categoryId: CATEGORY_ID,
                amountCents: 1000,
                dueDate: '2027-01-10',
            };
            await expect(expensesService.create({ ...base, supplierId: CLIENT_ID }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: expect.stringContaining('apenas cliente'),
            });
            await expect(expensesService.create({ ...base, professionalId: INACTIVE_PROFESSIONAL_ID }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Profissional informado está inativo.',
            });
            await expect(expensesService.create({ ...base, categoryId: 'inexistente' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
            });
            await expect(expensesService.create({ ...base, professionalId: 'inexistente' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(expensesService.create({ ...base, departmentId: 'inexistente' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
        });

        it('aceita pagamento inicial parcial ou total', async () => {
            const partial = await expensesService.create(
                {
                    description: 'Parcial',
                    categoryId: CATEGORY_ID,
                    amountCents: 10000,
                    dueDate: '2027-01-10',
                    initialPayment: {
                        amountCents: 4000,
                        paidAt: new Date('2026-12-29T10:00:00.000Z'),
                        paymentMethodId: PAYMENT_METHOD_ID,
                    },
                },
                ACTOR_ID,
            );
            expect(partial.status).toBe('partial');
            expect(partial.paidTotalCents).toBe(4000);
            expect(partial.remainingCents).toBe(6000);
            expect(partial.payments).toHaveLength(1);
            expect(partial.payments?.[0]?.paymentMethodName).toBe('Pix');

            const paid = await expensesService.create(
                {
                    description: 'Total',
                    categoryId: CATEGORY_ID,
                    amountCents: 10000,
                    dueDate: '2027-01-10',
                    initialPayment: { amountCents: 10000, paidAt: new Date('2026-12-29T10:00:00.000Z') },
                },
                ACTOR_ID,
            );
            expect(paid.status).toBe('paid');
            expect(paid.remainingCents).toBe(0);
        });

        it('registra múltiplos pagamentos parciais, quita, bloqueia excesso e desfaz pagamento', async () => {
            const expense = await expensesService.create(
                {
                    description: 'Parcela',
                    categoryId: CATEGORY_ID,
                    amountCents: 10000,
                    dueDate: '2027-01-10',
                },
                ACTOR_ID,
            );

            const afterFirst = await expensesService.addPayment(
                expense.id,
                { amountCents: 3000, paidAt: new Date('2026-12-29T10:00:00.000Z'), paymentMethodId: PAYMENT_METHOD_ID },
                ACTOR_ID,
            );
            expect(afterFirst.status).toBe('partial');
            expect(afterFirst.paidTotalCents).toBe(3000);

            await expect(expensesService.addPayment(expense.id, { amountCents: 8000, paidAt: new Date() }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(
                expensesService.addPayment(expense.id, { amountCents: 1000, paidAt: new Date(), paymentMethodId: INACTIVE_PAYMENT_METHOD_ID }, ACTOR_ID),
            ).rejects.toMatchObject({ statusCode: 400 });

            const paid = await expensesService.addPayment(expense.id, { amountCents: 7000, paidAt: new Date('2026-12-30T10:00:00.000Z') }, ACTOR_ID);
            expect(paid.status).toBe('paid');
            expect(paid.remainingCents).toBe(0);
            await expect(expensesService.addPayment(expense.id, { amountCents: 100, paidAt: new Date() }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });

            const paymentId = paid.payments?.[0]?.id;
            expect(paymentId).toBeTruthy();
            const reopened = await expensesService.removePayment(expense.id, paymentId!, ACTOR_ID);
            expect(reopened.status).toBe('partial');
            expect(reopened.paidTotalCents).toBe(7000);
            expect(reopened.payments).toHaveLength(1);
        });

        it('edita despesa pendente aplicando novos vínculos e impede valor menor que o pago', async () => {
            const expense = await expensesService.create(
                {
                    description: 'Editável',
                    categoryId: CATEGORY_ID,
                    amountCents: 10000,
                    dueDate: '2027-01-10',
                    initialPayment: { amountCents: 4000, paidAt: new Date('2026-12-29T10:00:00.000Z') },
                },
                ACTOR_ID,
            );

            await expect(expensesService.update(expense.id, { amountCents: 3000 }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });

            const updated = await expensesService.update(
                expense.id,
                {
                    description: 'Atualizada',
                    professionalId: PROFESSIONAL_ID,
                    departmentId: DEPARTMENT_ID,
                    supplierId: SUPPLIER_ID,
                    amountCents: 12000,
                },
                ACTOR_ID,
            );
            expect(updated.description).toBe('Atualizada');
            expect(updated.professionalName).toBe('Dra. Ana Cardoso');
            expect(updated.departmentName).toBe('Recepção');
            expect(updated.amountCents).toBe(12000);
            expect(updated.status).toBe('partial');

            const paid = await expensesService.addPayment(expense.id, { amountCents: 8000, paidAt: new Date() }, ACTOR_ID);
            expect(paid.status).toBe('paid');
            await expect(expensesService.update(expense.id, { description: 'Não pode' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });
        });

        it('cancela apenas despesas sem pagamentos e impede pagamento/exclusão indevidos', async () => {
            const withPayment = await expensesService.create(
                {
                    description: 'Com pagamento',
                    categoryId: CATEGORY_ID,
                    amountCents: 5000,
                    dueDate: '2027-01-10',
                    initialPayment: { amountCents: 1000, paidAt: new Date() },
                },
                ACTOR_ID,
            );
            await expect(expensesService.cancel(withPayment.id, 'Duplicada', ACTOR_ID)).rejects.toMatchObject({
                statusCode: 409,
            });
            await expect(expensesService.delete(withPayment.id, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });

            const pending = await expensesService.create({ description: 'Cancelável', categoryId: CATEGORY_ID, amountCents: 5000, dueDate: '2027-01-10' }, ACTOR_ID);
            const cancelled = await expensesService.cancel(pending.id, '  Duplicada ', ACTOR_ID);
            expect(cancelled.status).toBe('cancelled');
            expect(cancelled.cancellationReason).toBe('Duplicada');
            await expect(expensesService.cancel(pending.id, null, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });
            await expect(expensesService.addPayment(pending.id, { amountCents: 100, paidAt: new Date() }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 409 });
        });

        it('impede excluir ocorrência recorrente e permite excluir avulsa sem pagamentos', async () => {
            const pending = await expensesService.create({ description: 'Avulsa', categoryId: CATEGORY_ID, amountCents: 5000, dueDate: '2027-01-10' }, ACTOR_ID);
            await expensesService.delete(pending.id, ACTOR_ID);
            await expect(expensesService.show(pending.id)).rejects.toMatchObject({ statusCode: 404 });

            const recurringLike: typeof pending = {
                ...pending,
                id: 'generated-expense',
                origin: 'recurring',
                recurringExpenseId: 'recurring-1',
            };
            expensesRepo.items.push(recurringLike);
            await expect(expensesService.delete('generated-expense', ACTOR_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: expect.stringContaining('recorrência'),
            });
        });

        it('lista com filtros de atraso, profissional e resumo do filtro', async () => {
            await expensesService.create(
                {
                    description: 'Vencida',
                    categoryId: CATEGORY_ID,
                    amountCents: 10000,
                    dueDate: '2026-12-20',
                    professionalId: PROFESSIONAL_ID,
                },
                ACTOR_ID,
            );
            await expensesService.create({ description: 'Futura', categoryId: CATEGORY_ID, amountCents: 20000, dueDate: '2027-01-10' }, ACTOR_ID);

            const overdue = await expensesService.list({ page: 1, limit: 10, status: 'overdue' });
            expect(overdue.expenses).toHaveLength(1);
            expect(overdue.expenses[0]?.isOverdue).toBe(true);
            expect(overdue.summary).toMatchObject({ openCount: 1, overdueCount: 1, overdueTotalCents: 10000 });
            expect(overdue.meta.totalPages).toBe(1);

            const byProfessional = await expensesService.list({
                page: 1,
                limit: 10,
                professionalId: PROFESSIONAL_ID,
            });
            expect(byProfessional.expenses).toHaveLength(1);

            const open = await expensesService.list({ page: 1, limit: 10, status: 'open', orderBy: 'due_asc' });
            expect(open.expenses.map((item) => item.description)).toEqual(['Vencida', 'Futura']);
        });

        it('calcula resumo de fluxo de caixa com resultado líquido e período', async () => {
            expensesRepo.aggregate = {
                incomeReceivedCents: 90000,
                expensesPaidCents: 35000,
                openPayablesCents: 12000,
                overduePayablesCents: 2000,
                activeRecurringMonthlyCents: 15000,
            };

            const summary = await expensesService.cashFlowSummary({
                startDate: new Date('2026-12-01T03:00:00.000Z'),
                endDate: new Date('2027-01-01T02:59:59.000Z'),
            });

            expect(summary).toEqual({
                periodStart: '2026-12-01',
                periodEnd: '2026-12-31',
                incomeReceivedCents: 90000,
                expensesPaidCents: 35000,
                netResultCents: 55000,
                openPayablesCents: 12000,
                overduePayablesCents: 2000,
                activeRecurringMonthlyCents: 15000,
            });
        });
    });

    describe('[recurring]: despesas recorrentes e job mensal', () => {
        it('cria modelo recorrente e já gera a competência atual com vencimento ajustado', async () => {
            const template = await recurringService.create(
                {
                    description: 'Aluguel da clínica',
                    supplierId: SUPPLIER_ID,
                    categoryId: CATEGORY_ID,
                    professionalId: PROFESSIONAL_ID,
                    departmentId: DEPARTMENT_ID,
                    amountCents: 150000,
                    dayOfMonth: 31,
                    startDate: '2026-12-01',
                },
                ACTOR_ID,
            );

            expect(template.professionalName).toBe('Dra. Ana Cardoso');
            expect(template.departmentName).toBe('Recepção');
            expect(template.isActive).toBe(true);
            expect(recurringRepo.occurrences.get(`${template.id}|2026-12-01`)).toBe('generated-1');
            expect(auditLogger.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'recurring_expense.created' }), expect.anything());
            expect(auditLogger.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'recurring_expense.generated' }), expect.anything());
        });

        it('ajusta dia 31 para o último dia do mês, valida vigência e é idempotente ao gerar', async () => {
            const template = await recurringService.create(
                {
                    description: 'Internet',
                    categoryId: CATEGORY_ID,
                    amountCents: 20000,
                    dayOfMonth: 31,
                    startDate: '2027-01-01',
                    endDate: '2027-03-31',
                },
                ACTOR_ID,
            );
            expect(recurringRepo.occurrences.size).toBe(0);

            const generated = await recurringService.generateForMonth(template.id, '2027-02', ACTOR_ID);
            expect(generated).toMatchObject({
                competenceDate: '2027-02-01',
                dueDate: '2027-02-28',
                created: true,
            });
            const repeated = await recurringService.generateForMonth(template.id, '2027-02', ACTOR_ID);
            expect(repeated).toMatchObject({ created: false, expenseId: generated.expenseId });

            await expect(recurringService.generateForMonth(template.id, '2027-04', ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(recurringService.generateForMonth(template.id, '2027-13', ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
        });

        it('job mensal gera apenas modelos ativos dentro da vigência e é idempotente', async () => {
            const active = await recurringService.create(
                {
                    description: 'Aluguel',
                    categoryId: CATEGORY_ID,
                    amountCents: 100000,
                    dayOfMonth: 10,
                    startDate: '2026-12-01',
                },
                ACTOR_ID,
            );
            await recurringService.create(
                {
                    description: 'Futura',
                    categoryId: CATEGORY_ID,
                    amountCents: 50000,
                    dayOfMonth: 5,
                    startDate: '2027-02-01',
                },
                ACTOR_ID,
            );
            const inactive = await recurringService.create(
                {
                    description: 'Pausada',
                    categoryId: CATEGORY_ID,
                    amountCents: 30000,
                    dayOfMonth: 5,
                    startDate: '2027-02-01',
                },
                ACTOR_ID,
            );
            await recurringService.update(inactive.id, { isActive: false }, ACTOR_ID);

            // O modelo ativo já gerou dezembro na criação; uma nova execução não duplica.
            const currentRun = await recurringService.generateCurrentMonthForAll();
            expect(currentRun.generated).toBe(0);
            expect(currentRun.results.every((result) => result.created === false)).toBe(true);
            expect(recurringRepo.occurrences.has(`${active.id}|2026-12-01`)).toBe(true);
        });

        it('atualiza modelo recorrente, valida vínculos e mantém ocorrências já geradas', async () => {
            const template = await recurringService.create(
                {
                    description: 'Água',
                    categoryId: CATEGORY_ID,
                    amountCents: 8000,
                    dayOfMonth: 15,
                    startDate: '2026-12-01',
                    professionalId: PROFESSIONAL_ID,
                },
                ACTOR_ID,
            );

            const updated = await recurringService.update(template.id, { amountCents: 9500, professionalId: null, departmentId: DEPARTMENT_ID, dayOfMonth: 20 }, ACTOR_ID);
            expect(updated.amountCents).toBe(9500);
            expect(updated.professionalId).toBeNull();
            expect(updated.professionalName).toBeNull();
            expect(updated.departmentName).toBe('Recepção');
            expect(recurringRepo.occurrences.get(`${template.id}|2026-12-01`)).toBe('generated-1');

            await expect(recurringService.update(template.id, { endDate: '2026-11-30' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(recurringService.update(template.id, { supplierId: CLIENT_ID }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(recurringService.update(template.id, { professionalId: INACTIVE_PROFESSIONAL_ID }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });

            await recurringService.delete(template.id, ACTOR_ID);
            await expect(recurringService.show(template.id)).rejects.toMatchObject({ statusCode: 404 });
        });
    });

    describe('[job]: lock e execução', () => {
        it('ignora execução quando outra instância detém o lock', async () => {
            const generate = vi.fn();
            const result = await runRecurringExpensesGeneration({
                service: { generateCurrentMonthForAll: generate },
                lockClient: { set: vi.fn().mockResolvedValue(null), eval: vi.fn() },
            });
            expect(result).toEqual({ skipped: true });
            expect(generate).not.toHaveBeenCalled();
        });

        it('executa, libera o lock e retorna contadores', async () => {
            const generate = vi.fn().mockResolvedValue({
                competenceMonth: '2026-12',
                processed: 2,
                generated: 1,
                results: [],
            });
            const evalMock = vi.fn().mockResolvedValue(1);
            const result = await runRecurringExpensesGeneration({
                service: { generateCurrentMonthForAll: generate },
                lockClient: { set: vi.fn().mockResolvedValue('OK'), eval: evalMock },
            });
            expect(result).toMatchObject({ skipped: false, competenceMonth: '2026-12', processed: 2, generated: 1 });
            expect(generate).toHaveBeenCalledOnce();
            expect(evalMock).toHaveBeenCalledOnce();
        });
    });
});
