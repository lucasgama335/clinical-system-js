import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { appointments } from './appointments.schema';
import { users } from './auth.schema';
import { patients } from './patients.schema';

export const clinicalServiceCategory = pgEnum('clinical_service_category', ['consultation', 'exam', 'procedure', 'session']);
export const clinicalServiceType = pgEnum('clinical_service_type', [
    'medicina',
    'enfermagem',
    'psicologia',
    'nutricao',
    'fisioterapia',
    'farmacia',
    'fonoaudiologia',
    'biomedicina',
    'educacao_fisica',
    'servico_social',
    'biologia',
    'medicina_veterinaria',
    'radiologia',
    'quimica',
    'odontologia',
    'outro',
]);
export const financialPricingMode = pgEnum('financial_pricing_mode', ['cash', 'installment']);
export const commissionBase = pgEnum('commission_base', ['net', 'gross']);
export const financialBillingType = pgEnum('financial_billing_type', ['private', 'insurance']);
export const financialOrderStatus = pgEnum('financial_order_status', ['pending', 'partial', 'paid', 'cancelled']);
export const professionalPayoutStatus = pgEnum('professional_payout_status', ['paid', 'cancelled']);

export type ClinicalServiceCategory = (typeof clinicalServiceCategory.enumValues)[number];
export type ClinicalServiceType = (typeof clinicalServiceType.enumValues)[number];
export type FinancialPricingMode = (typeof financialPricingMode.enumValues)[number];
export type CommissionBase = (typeof commissionBase.enumValues)[number];
export type FinancialBillingType = (typeof financialBillingType.enumValues)[number];
export type FinancialOrderStatus = (typeof financialOrderStatus.enumValues)[number];
export type ProfessionalPayoutStatus = (typeof professionalPayoutStatus.enumValues)[number];

export interface ProfessionalPayoutItemSnapshotJson {
    itemId: string;
    orderId: string;
    occurredAt: string;
    patientName: string;
    serviceName: string;
    category: ClinicalServiceCategory;
    quantity: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
}

export const clinicalServices = pgTable(
    'clinical_services',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 180 }).notNull(),
        category: clinicalServiceCategory('category').notNull(),
        serviceType: clinicalServiceType('service_type'),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        cashPriceCents: integer('cash_price_cents').notNull(),
        installmentPriceCents: integer('installment_price_cents').notNull(),
        defaultMaterialCostCents: integer('default_material_cost_cents').default(0).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        notes: varchar('notes', { length: 500 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('clinical_services_cash_price_non_neg_chk', sql`${table.cashPriceCents} >= 0`),
        check('clinical_services_inst_price_non_neg_chk', sql`${table.installmentPriceCents} >= 0`),
        check('clinical_services_material_cost_non_neg_chk', sql`${table.defaultMaterialCostCents} >= 0`),
        uniqueIndex('clinical_services_name_lower_uidx').on(sql`lower(${table.name})`),
        index('clinical_services_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
        index('clinical_services_category_active_idx').on(table.category, table.isActive),
        index('clinical_services_type_active_idx').on(table.serviceType, table.isActive),
        index('clinical_services_department_id_idx').on(table.departmentId),
    ],
);

export const paymentMethods = pgTable(
    'payment_methods',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        pricingMode: financialPricingMode('pricing_mode').notNull(),
        supportsInstallments: boolean('supports_installments').default(false).notNull(),
        maxInstallments: integer('max_installments').default(1).notNull(),
        defaultFeeBps: integer('default_fee_bps').default(0).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('payment_methods_max_inst_range_chk', sql`${table.maxInstallments} >= 1 AND ${table.maxInstallments} <= 24`),
        check('payment_methods_default_fee_bps_range_chk', sql`${table.defaultFeeBps} >= 0 AND ${table.defaultFeeBps} <= 10000`),
        uniqueIndex('payment_methods_name_lower_uidx').on(sql`lower(${table.name})`),
        index('payment_methods_active_idx').on(table.isActive),
    ],
);

export const paymentMethodFees = pgTable(
    'payment_method_fees',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        paymentMethodId: uuid('payment_method_id')
            .notNull()
            .references(() => paymentMethods.id, { onDelete: 'cascade' }),
        installments: integer('installments').notNull(),
        feeBps: integer('fee_bps').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('payment_method_fees_inst_range_chk', sql`${table.installments} >= 1 AND ${table.installments} <= 24`),
        check('payment_method_fees_bps_range_chk', sql`${table.feeBps} >= 0 AND ${table.feeBps} <= 10000`),
        uniqueIndex('payment_method_fees_method_inst_uidx').on(table.paymentMethodId, table.installments),
    ],
);

export const professionalCommissionRules = pgTable(
    'professional_commission_rules',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        professionalId: uuid('professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        defaultPercentageBps: integer('default_percentage_bps').default(7000).notNull(),
        commissionBase: commissionBase('commission_base').default('net').notNull(),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('prof_comm_rules_pct_bps_range_chk', sql`${table.defaultPercentageBps} >= 0 AND ${table.defaultPercentageBps} <= 10000`),
        uniqueIndex('prof_comm_rules_professional_uidx').on(table.professionalId),
    ],
);

export const professionalServiceCommissions = pgTable(
    'professional_service_commissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        professionalId: uuid('professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        serviceId: uuid('service_id')
            .notNull()
            .references(() => clinicalServices.id, { onDelete: 'cascade' }),
        percentageBps: integer('percentage_bps').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('prof_service_comm_pct_bps_range_chk', sql`${table.percentageBps} >= 0 AND ${table.percentageBps} <= 10000`),
        uniqueIndex('prof_service_comm_prof_service_uidx').on(table.professionalId, table.serviceId),
        index('prof_service_comm_service_id_idx').on(table.serviceId),
    ],
);

export const appointmentServices = pgTable(
    'appointment_services',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        appointmentId: uuid('appointment_id')
            .notNull()
            .references(() => appointments.id, { onDelete: 'cascade' }),
        serviceId: uuid('service_id').references(() => clinicalServices.id, { onDelete: 'set null' }),
        serviceName: varchar('service_name', { length: 180 }).notNull(),
        category: clinicalServiceCategory('category').notNull(),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }),
        quantity: integer('quantity').default(1).notNull(),
        cashPriceCents: integer('cash_price_cents').notNull(),
        installmentPriceCents: integer('installment_price_cents').notNull(),
        materialCostCents: integer('material_cost_cents').default(0).notNull(),
        materialCostNotes: varchar('material_cost_notes', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('appointment_services_qty_pos_chk', sql`${table.quantity} >= 1`),
        check('appointment_services_cash_non_neg_chk', sql`${table.cashPriceCents} >= 0`),
        check('appointment_services_inst_non_neg_chk', sql`${table.installmentPriceCents} >= 0`),
        check('appointment_services_mat_non_neg_chk', sql`${table.materialCostCents} >= 0`),
        index('appointment_services_appointment_id_idx').on(table.appointmentId),
    ],
);

export const financialOrders = pgTable(
    'financial_orders',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
        patientName: varchar('patient_name', { length: 180 }).notNull(),
        appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
        budgetId: uuid('budget_id'),
        billingType: financialBillingType('billing_type').default('private').notNull(),
        pricingMode: financialPricingMode('pricing_mode').default('cash').notNull(),
        status: financialOrderStatus('status').default('pending').notNull(),
        subtotalCents: integer('subtotal_cents').notNull(),
        discountCents: integer('discount_cents').default(0).notNull(),
        grossTotalCents: integer('gross_total_cents').notNull(),
        totalPaidCents: integer('total_paid_cents').default(0).notNull(),
        totalFeeCents: integer('total_fee_cents').default(0).notNull(),
        totalMaterialCostCents: integer('total_material_cost_cents').default(0).notNull(),
        netTotalCents: integer('net_total_cents').default(0).notNull(),
        notes: varchar('notes', { length: 500 }),
        occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('financial_orders_subtotal_non_neg_chk', sql`${table.subtotalCents} >= 0`),
        check('financial_orders_discount_non_neg_chk', sql`${table.discountCents} >= 0`),
        check('financial_orders_gross_non_neg_chk', sql`${table.grossTotalCents} >= 0`),
        check('financial_orders_paid_non_neg_chk', sql`${table.totalPaidCents} >= 0`),
        check('financial_orders_fee_non_neg_chk', sql`${table.totalFeeCents} >= 0`),
        check('financial_orders_mat_non_neg_chk', sql`${table.totalMaterialCostCents} >= 0`),
        uniqueIndex('financial_orders_active_appointment_uidx')
            .on(table.appointmentId)
            .where(sql`${table.appointmentId} IS NOT NULL AND ${table.status} <> 'cancelled'`),
        uniqueIndex('financial_orders_budget_uidx')
            .on(table.budgetId)
            .where(sql`${table.budgetId} IS NOT NULL`),
        index('financial_orders_budget_id_idx').on(table.budgetId),
        index('financial_orders_occurred_at_idx').on(table.occurredAt, table.id),
        index('financial_orders_status_occurred_at_idx').on(table.status, table.occurredAt),
        index('financial_orders_patient_id_idx').on(table.patientId, table.occurredAt),
        index('financial_orders_patient_name_trgm_idx').using('gin', table.patientName.op('gin_trgm_ops')),
        index('financial_orders_active_occurred_status_idx')
            .on(table.occurredAt, table.status, table.id)
            .where(sql`${table.status} <> 'cancelled'`),
    ],
);

export const professionalPayouts = pgTable(
    'professional_payouts',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        professionalId: uuid('professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        periodStart: date('period_start').notNull(),
        periodEnd: date('period_end').notNull(),
        itemsCount: integer('items_count').notNull(),
        grossTotalCents: integer('gross_total_cents').notNull(),
        feeTotalCents: integer('fee_total_cents').notNull(),
        materialCostTotalCents: integer('material_cost_total_cents').notNull(),
        netTotalCents: integer('net_total_cents').notNull(),
        professionalTotalCents: integer('professional_total_cents').notNull(),
        clinicTotalCents: integer('clinic_total_cents').notNull(),
        status: professionalPayoutStatus('status').default('paid').notNull(),
        paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
        notes: varchar('notes', { length: 500 }),
        itemsSnapshot: jsonb('items_snapshot').$type<ProfessionalPayoutItemSnapshotJson[]>().notNull(),
        cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
        cancelledById: uuid('cancelled_by_id').references(() => users.id, { onDelete: 'set null' }),
        cancellationReason: varchar('cancellation_reason', { length: 300 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('prof_payouts_period_chk', sql`${table.periodEnd} >= ${table.periodStart}`),
        check('prof_payouts_items_pos_chk', sql`${table.itemsCount} >= 1`),
        check('prof_payouts_gross_non_neg_chk', sql`${table.grossTotalCents} >= 0`),
        check('prof_payouts_fee_non_neg_chk', sql`${table.feeTotalCents} >= 0`),
        check('prof_payouts_mat_non_neg_chk', sql`${table.materialCostTotalCents} >= 0`),
        check('prof_payouts_prof_non_neg_chk', sql`${table.professionalTotalCents} >= 0`),
        index('prof_payouts_prof_created_idx').on(table.professionalId, table.createdAt),
        index('prof_payouts_status_created_idx').on(table.status, table.createdAt),
        index('prof_payouts_paid_at_prof_idx')
            .on(table.paidAt, table.professionalId)
            .where(sql`${table.status} = 'paid'`),
    ],
);

export const financialOrderItems = pgTable(
    'financial_order_items',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        orderId: uuid('order_id')
            .notNull()
            .references(() => financialOrders.id, { onDelete: 'cascade' }),
        serviceId: uuid('service_id').references(() => clinicalServices.id, { onDelete: 'set null' }),
        serviceName: varchar('service_name', { length: 180 }).notNull(),
        category: clinicalServiceCategory('category').notNull(),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        quantity: integer('quantity').default(1).notNull(),
        unitPriceCents: integer('unit_price_cents').notNull(),
        allocatedDiscountCents: integer('allocated_discount_cents').default(0).notNull(),
        grossAmountCents: integer('gross_amount_cents').notNull(),
        allocatedFeeCents: integer('allocated_fee_cents').default(0).notNull(),
        netAmountCents: integer('net_amount_cents').default(0).notNull(),
        materialCostCents: integer('material_cost_cents').default(0).notNull(),
        materialCostNotes: varchar('material_cost_notes', { length: 200 }),
        commissionBase: commissionBase('commission_base').notNull(),
        commissionBaseAmountCents: integer('commission_base_amount_cents').default(0).notNull(),
        professionalPercentageBps: integer('professional_percentage_bps').notNull(),
        professionalAmountCents: integer('professional_amount_cents').default(0).notNull(),
        clinicAmountCents: integer('clinic_amount_cents').default(0).notNull(),
        payoutId: uuid('payout_id').references(() => professionalPayouts.id, { onDelete: 'set null' }),
    },
    (table) => [
        check('fin_order_items_qty_pos_chk', sql`${table.quantity} >= 1`),
        check('fin_order_items_unit_non_neg_chk', sql`${table.unitPriceCents} >= 0`),
        check('fin_order_items_disc_non_neg_chk', sql`${table.allocatedDiscountCents} >= 0`),
        check('fin_order_items_gross_non_neg_chk', sql`${table.grossAmountCents} >= 0`),
        check('fin_order_items_fee_non_neg_chk', sql`${table.allocatedFeeCents} >= 0`),
        check('fin_order_items_mat_non_neg_chk', sql`${table.materialCostCents} >= 0`),
        check('fin_order_items_comm_base_non_neg_chk', sql`${table.commissionBaseAmountCents} >= 0`),
        check('fin_order_items_prof_pct_range_chk', sql`${table.professionalPercentageBps} >= 0 AND ${table.professionalPercentageBps} <= 10000`),
        check('fin_order_items_prof_amt_non_neg_chk', sql`${table.professionalAmountCents} >= 0`),
        index('financial_order_items_order_id_idx').on(table.orderId),
        index('financial_order_items_prof_payout_idx').on(table.professionalId, table.payoutId),
        index('financial_order_items_dept_order_idx').on(table.departmentId, table.orderId),
        index('financial_order_items_prof_order_idx').on(table.professionalId, table.orderId),
    ],
);

export const financialPayments = pgTable(
    'financial_payments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        orderId: uuid('order_id')
            .notNull()
            .references(() => financialOrders.id, { onDelete: 'cascade' }),
        paymentMethodId: uuid('payment_method_id').references(() => paymentMethods.id, { onDelete: 'set null' }),
        paymentMethodName: varchar('payment_method_name', { length: 100 }).notNull(),
        installments: integer('installments').default(1).notNull(),
        grossAmountCents: integer('gross_amount_cents').notNull(),
        feeBps: integer('fee_bps').notNull(),
        feeCents: integer('fee_cents').notNull(),
        netAmountCents: integer('net_amount_cents').notNull(),
        paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('fin_payments_inst_range_chk', sql`${table.installments} >= 1 AND ${table.installments} <= 24`),
        check('fin_payments_gross_pos_chk', sql`${table.grossAmountCents} > 0`),
        check('fin_payments_fee_bps_range_chk', sql`${table.feeBps} >= 0 AND ${table.feeBps} <= 10000`),
        check('fin_payments_fee_non_neg_chk', sql`${table.feeCents} >= 0`),
        index('financial_payments_order_id_idx').on(table.orderId),
    ],
);

export const clinicalServiceDepartments = pgTable(
    'clinical_service_departments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        serviceId: uuid('service_id')
            .notNull()
            .references(() => clinicalServices.id, { onDelete: 'cascade' }),
        departmentId: uuid('department_id')
            .notNull()
            .references(() => departments.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('clinical_service_depts_svc_dept_uidx').on(table.serviceId, table.departmentId), index('clinical_service_depts_dept_id_idx').on(table.departmentId)],
);

export const clinicalServiceProfessionals = pgTable(
    'clinical_service_professionals',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        serviceId: uuid('service_id')
            .notNull()
            .references(() => clinicalServices.id, { onDelete: 'cascade' }),
        professionalId: uuid('professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('clinical_service_profs_svc_prof_uidx').on(table.serviceId, table.professionalId),
        index('clinical_service_profs_prof_id_idx').on(table.professionalId),
    ],
);

export const paymentMethodDepartments = pgTable(
    'payment_method_departments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        paymentMethodId: uuid('payment_method_id')
            .notNull()
            .references(() => paymentMethods.id, { onDelete: 'cascade' }),
        departmentId: uuid('department_id')
            .notNull()
            .references(() => departments.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('payment_method_depts_method_dept_uidx').on(table.paymentMethodId, table.departmentId),
        index('payment_method_depts_dept_id_idx').on(table.departmentId),
    ],
);

export const paymentMethodProfessionals = pgTable(
    'payment_method_professionals',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        paymentMethodId: uuid('payment_method_id')
            .notNull()
            .references(() => paymentMethods.id, { onDelete: 'cascade' }),
        professionalId: uuid('professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('payment_method_profs_method_prof_uidx').on(table.paymentMethodId, table.professionalId),
        index('payment_method_profs_prof_id_idx').on(table.professionalId),
    ],
);
