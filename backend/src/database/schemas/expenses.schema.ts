import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { users } from './auth.schema';
import { paymentMethods } from './financial.schema';

export const financialPartnerKind = pgEnum('financial_partner_kind', ['client', 'supplier', 'both']);
export const financialPersonType = pgEnum('financial_person_type', ['individual', 'company']);
export const financialExpenseStatus = pgEnum('financial_expense_status', ['pending', 'partial', 'paid', 'cancelled']);
export const financialExpenseOrigin = pgEnum('financial_expense_origin', ['one_off', 'recurring']);

export type FinancialPartnerKind = (typeof financialPartnerKind.enumValues)[number];
export type FinancialPersonType = (typeof financialPersonType.enumValues)[number];
export type FinancialExpenseStatus = (typeof financialExpenseStatus.enumValues)[number];
export type FinancialExpenseOrigin = (typeof financialExpenseOrigin.enumValues)[number];

export const financialPartners = pgTable(
    'financial_partners',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        kind: financialPartnerKind('kind').default('supplier').notNull(),
        personType: financialPersonType('person_type').default('company').notNull(),
        name: varchar('name', { length: 180 }).notNull(),
        document: varchar('document', { length: 20 }),
        email: varchar('email', { length: 254 }),
        phone: varchar('phone', { length: 30 }),
        notes: varchar('notes', { length: 500 }),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('financial_partners_document_uidx')
            .on(table.document)
            .where(sql`${table.document} IS NOT NULL`),
        index('financial_partners_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
        index('financial_partners_kind_active_idx').on(table.kind, table.isActive),
    ],
);

export const expenseCategories = pgTable(
    'expense_categories',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        description: varchar('description', { length: 300 }),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('expense_categories_name_lower_uidx').on(sql`lower(${table.name})`), index('expense_categories_active_idx').on(table.isActive)],
);

export const recurringExpenses = pgTable(
    'recurring_expenses',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        description: varchar('description', { length: 200 }).notNull(),
        supplierId: uuid('supplier_id').references(() => financialPartners.id, { onDelete: 'restrict' }),
        categoryId: uuid('category_id')
            .notNull()
            .references(() => expenseCategories.id, { onDelete: 'restrict' }),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        amountCents: integer('amount_cents').notNull(),
        dayOfMonth: integer('day_of_month').notNull(),
        startDate: date('start_date').notNull(),
        endDate: date('end_date'),
        isActive: boolean('is_active').default(true).notNull(),
        notes: varchar('notes', { length: 500 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('recurring_expenses_amount_pos_chk', sql`${table.amountCents} > 0`),
        check('recurring_expenses_day_range_chk', sql`${table.dayOfMonth} >= 1 AND ${table.dayOfMonth} <= 31`),
        check('recurring_expenses_period_chk', sql`${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`),
        index('recurring_expenses_active_period_idx').on(table.isActive, table.startDate, table.endDate),
        index('recurring_expenses_supplier_id_idx').on(table.supplierId),
        index('recurring_expenses_category_id_idx').on(table.categoryId),
        index('recurring_expenses_professional_id_idx').on(table.professionalId),
        index('recurring_expenses_department_id_idx').on(table.departmentId),
    ],
);

export const financialExpenses = pgTable(
    'financial_expenses',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        description: varchar('description', { length: 200 }).notNull(),
        supplierId: uuid('supplier_id').references(() => financialPartners.id, { onDelete: 'restrict' }),
        categoryId: uuid('category_id')
            .notNull()
            .references(() => expenseCategories.id, { onDelete: 'restrict' }),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        amountCents: integer('amount_cents').notNull(),
        paidTotalCents: integer('paid_total_cents').default(0).notNull(),
        status: financialExpenseStatus('status').default('pending').notNull(),
        origin: financialExpenseOrigin('origin').default('one_off').notNull(),
        dueDate: date('due_date').notNull(),
        competenceDate: date('competence_date'),
        recurringExpenseId: uuid('recurring_expense_id').references(() => recurringExpenses.id, { onDelete: 'set null' }),
        notes: varchar('notes', { length: 500 }),
        cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
        cancelledById: uuid('cancelled_by_id').references(() => users.id, { onDelete: 'set null' }),
        cancellationReason: varchar('cancellation_reason', { length: 300 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('financial_expenses_amount_pos_chk', sql`${table.amountCents} > 0`),
        check('financial_expenses_paid_range_chk', sql`${table.paidTotalCents} >= 0 AND ${table.paidTotalCents} <= ${table.amountCents}`),
        uniqueIndex('financial_expenses_recurring_competence_uidx')
            .on(table.recurringExpenseId, table.competenceDate)
            .where(sql`${table.recurringExpenseId} IS NOT NULL AND ${table.competenceDate} IS NOT NULL`),
        index('financial_expenses_status_due_date_idx').on(table.status, table.dueDate),
        index('financial_expenses_due_date_id_idx').on(table.dueDate, table.id),
        index('financial_expenses_supplier_id_idx').on(table.supplierId),
        index('financial_expenses_category_id_idx').on(table.categoryId),
        index('financial_expenses_professional_id_idx').on(table.professionalId),
        index('financial_expenses_department_id_idx').on(table.departmentId),
        index('financial_expenses_recurring_id_idx').on(table.recurringExpenseId),
        index('financial_expenses_description_trgm_idx').using('gin', table.description.op('gin_trgm_ops')),
    ],
);

export const expensePayments = pgTable(
    'expense_payments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        expenseId: uuid('expense_id')
            .notNull()
            .references(() => financialExpenses.id, { onDelete: 'cascade' }),
        amountCents: integer('amount_cents').notNull(),
        paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
        paymentMethodId: uuid('payment_method_id').references(() => paymentMethods.id, { onDelete: 'set null' }),
        paymentMethodName: varchar('payment_method_name', { length: 100 }),
        notes: varchar('notes', { length: 300 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('expense_payments_amount_pos_chk', sql`${table.amountCents} > 0`),
        index('expense_payments_expense_id_idx').on(table.expenseId),
        index('expense_payments_paid_at_idx').on(table.paidAt),
    ],
);
