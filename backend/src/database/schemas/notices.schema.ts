import { boolean, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { users } from './auth.schema';

export const noticeAudienceType = pgEnum('notice_audience_type', ['all', 'departments', 'users']);

export const notices = pgTable(
    'notices',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        title: varchar('title', { length: 150 }).notNull(),
        message: text('message').notNull(),
        audienceType: noticeAudienceType('audience_type').default('all').notNull(),
        isBlocking: boolean('is_blocking').default(false).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('notices_active_created_at_idx').on(table.isActive, table.createdAt),
        index('notices_expires_at_idx').on(table.expiresAt),
        index('notices_title_trgm_idx').using('gin', table.title.op('gin_trgm_ops')),
    ],
);

export const noticeDepartments = pgTable(
    'notice_departments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        noticeId: uuid('notice_id')
            .notNull()
            .references(() => notices.id, { onDelete: 'cascade' }),
        departmentId: uuid('department_id')
            .notNull()
            .references(() => departments.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('notice_departments_notice_department_uidx').on(table.noticeId, table.departmentId),
        index('notice_departments_department_id_idx').on(table.departmentId),
    ],
);

export const noticeUsers = pgTable(
    'notice_users',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        noticeId: uuid('notice_id')
            .notNull()
            .references(() => notices.id, { onDelete: 'cascade' }),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('notice_users_notice_user_uidx').on(table.noticeId, table.userId), index('notice_users_user_id_idx').on(table.userId)],
);

export const noticeViews = pgTable(
    'notice_views',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        noticeId: uuid('notice_id')
            .notNull()
            .references(() => notices.id, { onDelete: 'cascade' }),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        viewedAt: timestamp('viewed_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('notice_views_notice_user_uidx').on(table.noticeId, table.userId), index('notice_views_user_id_idx').on(table.userId)],
);
