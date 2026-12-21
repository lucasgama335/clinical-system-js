import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { users } from './auth.schema';
import { patients } from './patients.schema';

export const appointmentStatus = pgEnum('appointment_status', [
    'scheduled',
    'rescheduled',
    'confirmed',
    'waiting_room',
    'in_progress',
    'completed',
    'cancelled',
    'no_show',
    'waitlist',
]);

export const appointmentType = pgEnum('appointment_type', ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up']);

export const appointmentGrantAccessLevel = pgEnum('appointment_grant_access_level', ['read', 'manage']);

export const appointments = pgTable(
    'appointments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
        patientName: varchar('patient_name', { length: 180 }).notNull(),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
        endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
        type: appointmentType('type').default('consultation').notNull(),
        status: appointmentStatus('status').default('scheduled').notNull(),
        waitingRoomAt: timestamp('waiting_room_at', { withTimezone: true }),
        inProgressAt: timestamp('in_progress_at', { withTimezone: true }),
        completedAt: timestamp('completed_at', { withTimezone: true }),
        attendanceDurationSeconds: integer('attendance_duration_seconds'),
        notes: varchar('notes', { length: 500 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        check('appointments_ends_after_starts_chk', sql`${table.endsAt} > ${table.startsAt}`),
        index('appointments_starts_at_id_idx').on(table.startsAt, table.id),
        index('appointments_professional_starts_at_idx').on(table.professionalId, table.startsAt),
        index('appointments_department_starts_at_idx').on(table.departmentId, table.startsAt),
        index('appointments_patient_starts_at_idx').on(table.patientId, table.startsAt),
        index('appointments_status_starts_at_idx').on(table.status, table.startsAt),
        index('appointments_patient_name_trgm_idx').using('gin', table.patientName.op('gin_trgm_ops')),
        index('appointments_starts_at_status_prof_idx').on(
            table.startsAt,
            table.status,
            table.professionalId,
        ),
        index('appointments_starts_at_status_dept_idx').on(
            table.startsAt,
            table.status,
            table.departmentId,
        ),
        index('appointments_patient_future_active_idx')
            .on(table.patientId, table.startsAt)
            .where(sql`${table.status} IN ('scheduled', 'rescheduled', 'confirmed')`),
    ],
);

export const appointmentAccessGrants = pgTable(
    'appointment_access_grants',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        granteeUserId: uuid('grantee_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        targetProfessionalId: uuid('target_professional_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        accessLevel: appointmentGrantAccessLevel('access_level').default('read').notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        reason: varchar('reason', { length: 300 }),
        grantedById: uuid('granted_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('appointment_grants_grantee_target_uidx').on(table.granteeUserId, table.targetProfessionalId),
        index('appointment_grants_grantee_expires_idx').on(table.granteeUserId, table.expiresAt),
        index('appointment_grants_target_idx').on(table.targetProfessionalId),
    ],
);
