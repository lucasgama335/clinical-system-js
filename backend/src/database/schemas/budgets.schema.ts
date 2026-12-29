import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';
import { clinicalServiceCategory, clinicalServiceType, clinicalServices } from './financial.schema';
import { patientOdontograms, patients } from './patients.schema';
import { uploads } from './uploads.schema';

export const patientBudgetStatus = pgEnum('patient_budget_status', ['pending', 'approved', 'rejected']);

export interface BudgetDentalRegionJson {
    kind: 'tooth' | 'region';
    code: string;
    priceCents: number | null;
}

export interface BudgetRichTextMarkJson {
    type: 'bold' | 'italic' | 'underline';
}

export interface BudgetRichTextNodeJson {
    type: string;
    attrs?: Record<string, unknown>;
    content?: BudgetRichTextNodeJson[];
    text?: string;
    marks?: BudgetRichTextMarkJson[];
}

export interface BudgetRichTextDocumentJson {
    type: 'doc';
    content: BudgetRichTextNodeJson[];
}

export interface BudgetContractPatientSnapshotJson {
    name: string;
    cpf: string;
    rg: string;
    birthDate: string;
    age: number | null;
    email: string;
    phone: string;
    address: string;
}

export interface BudgetContractGuardianSnapshotJson {
    name: string;
    cpf: string;
    phone: string;
}

export interface BudgetContractProfessionalSnapshotJson {
    name: string;
    cpf: string;
    councilRegistration: string;
}

export interface BudgetContractClinicSnapshotJson {
    name: string;
    cnpj: string;
    phone: string;
    address: string;
}

export interface BudgetContractTreatmentSnapshotJson {
    serviceName: string;
    professionalName: string;
    regionsLabel: string;
    totalPriceCents: number;
}

export interface BudgetContractBudgetSnapshotJson {
    number: number;
    description: string;
    issueDate: string;
    dueDate: string | null;
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    treatments: BudgetContractTreatmentSnapshotJson[];
    generatedAt: string;
}

export interface BudgetContractSnapshotJson {
    patient: BudgetContractPatientSnapshotJson;
    guardian: BudgetContractGuardianSnapshotJson;
    professional: BudgetContractProfessionalSnapshotJson;
    clinic: BudgetContractClinicSnapshotJson;
    budget: BudgetContractBudgetSnapshotJson;
}

export const patientBudgets = pgTable(
    'patient_budgets',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        number: integer('number').notNull(),
        description: varchar('description', { length: 200 }).notNull(),
        issueDate: date('issue_date').notNull(),
        dueDate: date('due_date'),
        notes: varchar('notes', { length: 1000 }),
        status: patientBudgetStatus('status').default('pending').notNull(),
        responsibleProfessionalId: uuid('responsible_professional_id').references(() => users.id, { onDelete: 'set null' }),
        responsibleProfessionalName: varchar('responsible_professional_name', { length: 200 }).notNull(),
        subtotalCents: integer('subtotal_cents').notNull(),
        discountCents: integer('discount_cents').default(0).notNull(),
        totalCents: integer('total_cents').notNull(),
        rejectionReason: varchar('rejection_reason', { length: 500 }),
        rejectedAt: timestamp('rejected_at', { withTimezone: true }),
        rejectedById: uuid('rejected_by_id').references(() => users.id, { onDelete: 'set null' }),
        approvedAt: timestamp('approved_at', { withTimezone: true }),
        approvedById: uuid('approved_by_id').references(() => users.id, { onDelete: 'set null' }),
        sourceBudgetId: uuid('source_budget_id'),
        odontogramId: uuid('odontogram_id').references(() => patientOdontograms.id, { onDelete: 'set null' }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_budgets_patient_number_uidx').on(table.patientId, table.number),
        uniqueIndex('patient_budgets_odontogram_uidx').on(table.odontogramId),
        index('patient_budgets_patient_issue_idx').on(table.patientId, table.issueDate, table.id),
        index('patient_budgets_responsible_idx').on(table.responsibleProfessionalId),
        index('patient_budgets_created_by_idx').on(table.createdById),
        check('patient_budgets_subtotal_non_neg_chk', sql`${table.subtotalCents} >= 0`),
        check('patient_budgets_discount_non_neg_chk', sql`${table.discountCents} >= 0`),
        check('patient_budgets_discount_lte_subtotal_chk', sql`${table.discountCents} <= ${table.subtotalCents}`),
        check('patient_budgets_total_non_neg_chk', sql`${table.totalCents} >= 0`),
        check('patient_budgets_total_matches_chk', sql`${table.totalCents} = ${table.subtotalCents} - ${table.discountCents}`),
    ],
);

export const patientBudgetItems = pgTable(
    'patient_budget_items',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        budgetId: uuid('budget_id')
            .notNull()
            .references(() => patientBudgets.id, { onDelete: 'cascade' }),
        sortOrder: integer('sort_order').default(0).notNull(),
        serviceId: uuid('service_id').references(() => clinicalServices.id, { onDelete: 'set null' }),
        serviceName: varchar('service_name', { length: 180 }).notNull(),
        category: clinicalServiceCategory('category').notNull(),
        serviceType: clinicalServiceType('service_type'),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        singleValueForRegions: boolean('single_value_for_regions').default(true).notNull(),
        totalPriceCents: integer('total_price_cents').notNull(),
        regions: jsonb('regions').$type<BudgetDentalRegionJson[]>().default(sql`'[]'::jsonb`).notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_budget_items_budget_idx').on(table.budgetId, table.sortOrder),
        index('patient_budget_items_professional_idx').on(table.professionalId),
        index('patient_budget_items_service_idx').on(table.serviceId),
        check('patient_budget_items_sort_non_neg_chk', sql`${table.sortOrder} >= 0`),
        check('patient_budget_items_total_non_neg_chk', sql`${table.totalPriceCents} >= 0`),
    ],
);

export const budgetContractTemplates = pgTable(
    'budget_contract_templates',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 120 }).notNull(),
        title: varchar('title', { length: 200 }).notNull(),
        content: jsonb('content').$type<BudgetRichTextDocumentJson>().notNull(),
        allowPatientSignature: boolean('allow_patient_signature').default(false).notNull(),
        allowProfessionalSignature: boolean('allow_professional_signature').default(false).notNull(),
        isDefault: boolean('is_default').default(false).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('budget_contract_templates_name_lower_uidx').on(sql`lower(${table.name})`),
        uniqueIndex('budget_contract_templates_default_uidx')
            .on(table.isDefault)
            .where(sql`${table.isDefault} = true`),
        index('budget_contract_templates_updated_at_idx').on(table.updatedAt),
    ],
);

export const patientBudgetContracts = pgTable(
    'patient_budget_contracts',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        budgetId: uuid('budget_id')
            .notNull()
            .references(() => patientBudgets.id, { onDelete: 'cascade' }),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        title: varchar('title', { length: 200 }).notNull(),
        content: jsonb('content').$type<BudgetRichTextDocumentJson>().notNull(),
        snapshot: jsonb('snapshot').$type<BudgetContractSnapshotJson>().notNull(),
        allowPatientSignature: boolean('allow_patient_signature').default(false).notNull(),
        allowProfessionalSignature: boolean('allow_professional_signature').default(false).notNull(),
        pdfUploadId: uuid('pdf_upload_id').references(() => uploads.id, { onDelete: 'set null' }),
        generatedById: uuid('generated_by_id').references(() => users.id, { onDelete: 'set null' }),
        generatedAt: timestamp('generated_at', { withTimezone: true }).defaultNow().notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_budget_contracts_budget_uidx').on(table.budgetId),
        index('patient_budget_contracts_patient_idx').on(table.patientId),
        index('patient_budget_contracts_pdf_upload_idx').on(table.pdfUploadId),
    ],
);
