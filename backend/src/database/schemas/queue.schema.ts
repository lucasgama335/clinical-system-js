import { sql } from 'drizzle-orm';
import {
    boolean,
    date,
    index,
    inet,
    integer,
    pgEnum,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { appointments } from './appointments.schema';
import { users } from './auth.schema';
import { patients } from './patients.schema';

export const serviceLocationKind = pgEnum('service_location_kind', [
    'office',
    'counter',
    'exam_room',
    'triage',
    'procedure_room',
]);

export const tvPatientDisplayMode = pgEnum('tv_patient_display_mode', [
    'ticket_only',
    'initials',
    'first_name_initial',
    'full_name',
]);

export const tvTheme = pgEnum('tv_theme', ['light', 'dark']);

export const queueTicketPriority = pgEnum('queue_ticket_priority', ['normal', 'priority', 'urgent']);

export const queueTicketStatus = pgEnum('queue_ticket_status', [
    'waiting',
    'called',
    'in_service',
    'completed',
    'no_show',
    'cancelled',
]);

export const serviceLocations = pgTable(
    'service_locations',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        code: varchar('code', { length: 30 }),
        kind: serviceLocationKind('kind').default('office').notNull(),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        isActive: boolean('is_active').default(true).notNull(),
        displayOrder: integer('display_order').default(0).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('service_locations_code_lower_uidx')
            .on(sql`lower(${table.code})`)
            .where(sql`${table.code} IS NOT NULL`),
        index('service_locations_department_idx').on(table.departmentId),
        index('service_locations_active_order_idx').on(table.isActive, table.displayOrder, table.name),
    ],
);

export const userServiceLocations = pgTable(
    'user_service_locations',
    {
        userId: uuid('user_id')
            .primaryKey()
            .references(() => users.id, { onDelete: 'cascade' }),
        locationId: uuid('location_id')
            .notNull()
            .references(() => serviceLocations.id, { onDelete: 'cascade' }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [index('user_service_locations_location_idx').on(table.locationId)],
);

export const tvDisplays = pgTable(
    'tv_displays',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        description: varchar('description', { length: 300 }),
        patientDisplayMode: tvPatientDisplayMode('patient_display_mode').default('ticket_only').notNull(),
        showProfessionalName: boolean('show_professional_name').default(false).notNull(),
        showUpcomingQueue: boolean('show_upcoming_queue').default(true).notNull(),
        soundEnabled: boolean('sound_enabled').default(true).notNull(),
        ttsEnabled: boolean('tts_enabled').default(false).notNull(),
        theme: tvTheme('theme').default('dark').notNull(),
        footerMessage: varchar('footer_message', { length: 240 }),
        isActive: boolean('is_active').default(true).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('tv_displays_name_lower_uidx').on(sql`lower(${table.name})`),
        index('tv_displays_active_idx').on(table.isActive, table.name),
    ],
);

export const tvDisplayDepartments = pgTable(
    'tv_display_departments',
    {
        tvDisplayId: uuid('tv_display_id')
            .notNull()
            .references(() => tvDisplays.id, { onDelete: 'cascade' }),
        departmentId: uuid('department_id')
            .notNull()
            .references(() => departments.id, { onDelete: 'cascade' }),
    },
    (table) => [
        primaryKey({ name: 'tv_display_departments_pk', columns: [table.tvDisplayId, table.departmentId] }),
        index('tv_display_departments_department_idx').on(table.departmentId),
    ],
);

export const tvDisplayLocations = pgTable(
    'tv_display_locations',
    {
        tvDisplayId: uuid('tv_display_id')
            .notNull()
            .references(() => tvDisplays.id, { onDelete: 'cascade' }),
        locationId: uuid('location_id')
            .notNull()
            .references(() => serviceLocations.id, { onDelete: 'cascade' }),
    },
    (table) => [
        primaryKey({ name: 'tv_display_locations_pk', columns: [table.tvDisplayId, table.locationId] }),
        index('tv_display_locations_location_idx').on(table.locationId),
    ],
);

export const tvDisplayDevices = pgTable(
    'tv_display_devices',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        tvDisplayId: uuid('tv_display_id')
            .notNull()
            .references(() => tvDisplays.id, { onDelete: 'cascade' }),
        tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
        label: varchar('label', { length: 100 }),
        ipAddress: inet('ip_address'),
        userAgent: text('user_agent'),
        lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),
        pairedById: uuid('paired_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('tv_display_devices_display_idx').on(table.tvDisplayId),
        index('tv_display_devices_revoked_idx').on(table.revokedAt),
    ],
);

export const queueDailyCounters = pgTable(
    'queue_daily_counters',
    {
        clinicDate: date('clinic_date', { mode: 'string' }).notNull(),
        prefix: varchar('prefix', { length: 10 }).notNull(),
        lastNumber: integer('last_number').default(0).notNull(),
    },
    (table) => [primaryKey({ name: 'queue_daily_counters_pk', columns: [table.clinicDate, table.prefix] })],
);

export const queueTickets = pgTable(
    'queue_tickets',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        clinicDate: date('clinic_date', { mode: 'string' }).notNull(),
        prefix: varchar('prefix', { length: 10 }).notNull(),
        sequenceNumber: integer('sequence_number').notNull(),
        ticketCode: varchar('ticket_code', { length: 20 }).notNull(),
        priority: queueTicketPriority('priority').default('normal').notNull(),
        status: queueTicketStatus('status').default('waiting').notNull(),
        appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
        patientNameSnapshot: varchar('patient_name_snapshot', { length: 180 }),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalNameSnapshot: varchar('professional_name_snapshot', { length: 200 }),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentNameSnapshot: varchar('department_name_snapshot', { length: 100 }),
        locationId: uuid('location_id').references(() => serviceLocations.id, { onDelete: 'set null' }),
        locationNameSnapshot: varchar('location_name_snapshot', { length: 100 }),
        callCount: integer('call_count').default(0).notNull(),
        calledAt: timestamp('called_at', { withTimezone: true }),
        lastCalledAt: timestamp('last_called_at', { withTimezone: true }),
        inServiceAt: timestamp('in_service_at', { withTimezone: true }),
        finishedAt: timestamp('finished_at', { withTimezone: true }),
        lastCalledById: uuid('last_called_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('queue_tickets_day_prefix_seq_uidx').on(table.clinicDate, table.prefix, table.sequenceNumber),
        uniqueIndex('queue_tickets_day_code_uidx').on(table.clinicDate, table.ticketCode),
        uniqueIndex('queue_tickets_active_appointment_uidx')
            .on(table.appointmentId)
            .where(sql`${table.appointmentId} IS NOT NULL AND ${table.status} IN ('waiting','called','in_service')`),
        index('queue_tickets_day_status_priority_idx').on(table.clinicDate, table.status, table.priority, table.createdAt),
        index('queue_tickets_day_last_called_idx').on(table.clinicDate, table.lastCalledAt),
        index('queue_tickets_appointment_idx').on(table.appointmentId),
        index('queue_tickets_location_idx').on(table.locationId),
    ],
);

export const queueCallEvents = pgTable(
    'queue_call_events',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        ticketId: uuid('ticket_id')
            .notNull()
            .references(() => queueTickets.id, { onDelete: 'cascade' }),
        clinicDate: date('clinic_date', { mode: 'string' }).notNull(),
        ticketCode: varchar('ticket_code', { length: 20 }).notNull(),
        locationId: uuid('location_id').references(() => serviceLocations.id, { onDelete: 'set null' }),
        locationName: varchar('location_name', { length: 100 }).notNull(),
        calledById: uuid('called_by_id').references(() => users.id, { onDelete: 'set null' }),
        callNumber: integer('call_number').notNull(),
        calledAt: timestamp('called_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('queue_call_events_ticket_idx').on(table.ticketId),
        index('queue_call_events_day_called_idx').on(table.clinicDate, table.calledAt),
    ],
);
