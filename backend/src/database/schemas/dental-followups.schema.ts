import { sql } from 'drizzle-orm';
import { boolean, date, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { appointments } from './appointments.schema';
import { users } from './auth.schema';
import { patientBudgetItems, patientBudgets } from './budgets.schema';
import { clinicalServices, financialOrders } from './financial.schema';
import { patients } from './patients.schema';

export const dentalFollowupStage = pgEnum('dental_followup_stage', ['pre_lab', 'sent', 'lab', 'scheduled', 'done']);
export const dentalFollowupHistoryAction = pgEnum('dental_followup_history_action', [
    'created',
    'stage_changed',
    'details_updated',
    'appointment_linked',
    'financial_order_linked',
]);

export type DentalFollowupStage = (typeof dentalFollowupStage.enumValues)[number];
export type DentalFollowupHistoryAction = (typeof dentalFollowupHistoryAction.enumValues)[number];

export interface DentalFollowupHistoryChange {
    field: string;
    label: string;
    from: string | null;
    to: string | null;
}

export interface DentalFollowupHistoryMetadata {
    changes?: DentalFollowupHistoryChange[];
    appointment?: {
        id: string;
        startsAt?: string | null;
        endsAt?: string | null;
        status?: string | null;
        professionalName?: string | null;
    };
    financialOrder?: {
        id: string;
        status?: string | null;
        totalCents?: number | null;
        totalPaidCents?: number | null;
    };
}

export const dentalLaboratories = pgTable(
    'dental_laboratories',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 120 }).notNull(),
        whatsappPhone: varchar('whatsapp_phone', { length: 20 }).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('dental_laboratories_name_lower_uidx').on(sql`lower(${table.name})`),
        index('dental_laboratories_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
        index('dental_laboratories_active_idx').on(table.isActive),
    ],
);

export const dentalLabels = pgTable(
    'dental_labels',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 60 }).notNull(),
        color: varchar('color', { length: 7 }).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('dental_labels_name_lower_uidx').on(sql`lower(${table.name})`), index('dental_labels_active_idx').on(table.isActive)],
);

export const dentalFollowups = pgTable(
    'dental_followups',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
        patientName: varchar('patient_name', { length: 180 }).notNull(),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        serviceId: uuid('service_id').references(() => clinicalServices.id, { onDelete: 'set null' }),
        serviceName: varchar('service_name', { length: 180 }).notNull(),
        description: text('description').notNull(),
        stage: dentalFollowupStage('stage').default('pre_lab').notNull(),
        labelId: uuid('label_id').references(() => dentalLabels.id, { onDelete: 'set null' }),
        toothCodes: jsonb('tooth_codes').$type<string[]>().default([]).notNull(),
        regions: jsonb('regions').$type<string[]>().default([]).notNull(),
        color: varchar('color', { length: 7 }),
        laboratoryId: uuid('laboratory_id').references(() => dentalLaboratories.id, { onDelete: 'set null' }),
        laboratoryName: varchar('laboratory_name', { length: 120 }),
        labInstructions: text('lab_instructions'),
        sentDate: date('sent_date'),
        deliveryDueDate: date('delivery_due_date'),
        appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
        financialOrderId: uuid('financial_order_id').references(() => financialOrders.id, { onDelete: 'set null' }),
        budgetId: uuid('budget_id').references(() => patientBudgets.id, { onDelete: 'set null' }),
        budgetItemId: uuid('budget_item_id').references(() => patientBudgetItems.id, { onDelete: 'set null' }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('dental_followups_stage_updated_idx').on(table.stage, table.updatedAt),
        index('dental_followups_stage_due_date_idx').on(table.stage, table.deliveryDueDate),
        index('dental_followups_professional_stage_idx').on(table.professionalId, table.stage),
        index('dental_followups_patient_id_idx').on(table.patientId),
        index('dental_followups_service_id_idx').on(table.serviceId),
        index('dental_followups_laboratory_id_idx').on(table.laboratoryId),
        index('dental_followups_label_id_idx').on(table.labelId),
        index('dental_followups_appointment_id_idx').on(table.appointmentId),
        index('dental_followups_financial_order_id_idx').on(table.financialOrderId),
        index('dental_followups_budget_id_idx').on(table.budgetId),
        uniqueIndex('dental_followups_budget_item_uidx')
            .on(table.budgetItemId)
            .where(sql`${table.budgetItemId} IS NOT NULL`),
        index('dental_followups_patient_name_trgm_idx').using('gin', table.patientName.op('gin_trgm_ops')),
        index('dental_followups_service_name_trgm_idx').using('gin', table.serviceName.op('gin_trgm_ops')),
        index('dental_followups_laboratory_name_trgm_idx').using('gin', table.laboratoryName.op('gin_trgm_ops')),
    ],
);

export const dentalFollowupNotes = pgTable(
    'dental_followup_notes',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        followupId: uuid('followup_id')
            .notNull()
            .references(() => dentalFollowups.id, { onDelete: 'cascade' }),
        authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
        authorName: varchar('author_name', { length: 200 }).notNull(),
        content: text('content').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [index('dental_followup_notes_followup_created_idx').on(table.followupId, table.createdAt)],
);

export const dentalFollowupHistory = pgTable(
    'dental_followup_history',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        followupId: uuid('followup_id')
            .notNull()
            .references(() => dentalFollowups.id, { onDelete: 'cascade' }),
        actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
        actorName: varchar('actor_name', { length: 200 }).notNull(),
        action: dentalFollowupHistoryAction('action').notNull(),
        fromStage: dentalFollowupStage('from_stage'),
        toStage: dentalFollowupStage('to_stage'),
        metadata: jsonb('metadata').$type<DentalFollowupHistoryMetadata>().default({}).notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [index('dental_followup_history_followup_created_idx').on(table.followupId, table.createdAt)],
);
