import { sql } from 'drizzle-orm';
import { boolean, index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';

export const departments = pgTable(
    'departments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        description: text('description'),
        // Quando true, o nome do departamento não é exposto em mensagens externas (ex.: WhatsApp)
        hideInExternalMessages: boolean('hide_in_external_messages').default(false).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('departments_name_lower_uidx').on(sql`lower(${table.name})`),
        index('departments_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
        index('departments_created_at_idx').on(table.createdAt),
    ],
);

export const userDepartments = pgTable(
    'user_departments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .references(() => users.id, { onDelete: 'cascade' })
            .notNull(),
        departmentId: uuid('department_id')
            .references(() => departments.id, { onDelete: 'cascade' })
            .notNull(),
        grantedById: uuid('granted_by_id').references(() => users.id, { onDelete: 'set null' }),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('user_departments_user_id_department_id_idx').on(table.userId, table.departmentId), index('user_departments_department_id_idx').on(table.departmentId)],
);

export const permissions = pgTable(
    'permissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        code: varchar('code', { length: 150 }).unique().notNull(),
        description: text('description').notNull(),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [index('permissions_code_trgm_idx').using('gin', table.code.op('gin_trgm_ops')), index('permissions_created_at_idx').on(table.createdAt)],
);

export const userPermissions = pgTable(
    'user_permissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .references(() => users.id, { onDelete: 'cascade' })
            .notNull(),
        permissionId: uuid('permission_id')
            .references(() => permissions.id, { onDelete: 'cascade' })
            .notNull(),
        grantedById: uuid('granted_by_id').references(() => users.id, { onDelete: 'set null' }),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('user_permissions_user_id_permission_id_idx').on(table.userId, table.permissionId), index('user_permissions_permission_id_idx').on(table.permissionId)],
);

export const departmentPermissions = pgTable(
    'department_permissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        departmentId: uuid('department_id')
            .references(() => departments.id, { onDelete: 'cascade' })
            .notNull(),
        permissionId: uuid('permission_id')
            .references(() => permissions.id, { onDelete: 'cascade' })
            .notNull(),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('department_permissions_department_id_permission_id_idx').on(table.departmentId, table.permissionId),
        index('department_permissions_permission_id_idx').on(table.permissionId),
    ],
);

export const permissionTemplates = pgTable(
    'permission_templates',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 100 }).notNull(),
        description: text('description'),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('permission_templates_name_lower_uidx').on(sql`lower(${table.name})`),
        index('permission_templates_created_at_idx').on(table.createdAt),
    ],
);

export const permissionTemplatePermissions = pgTable(
    'permission_template_permissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        templateId: uuid('template_id')
            .references(() => permissionTemplates.id, { onDelete: 'cascade' })
            .notNull(),
        permissionId: uuid('permission_id')
            .references(() => permissions.id, { onDelete: 'cascade' })
            .notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('permission_template_permissions_template_id_permission_id_idx').on(
            table.templateId,
            table.permissionId,
        ),
        index('permission_template_permissions_permission_id_idx').on(table.permissionId),
    ],
);

export const userDeniedPermissions = pgTable(
    'user_denied_permissions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .references(() => users.id, { onDelete: 'cascade' })
            .notNull(),
        permissionId: uuid('permission_id')
            .references(() => permissions.id, { onDelete: 'cascade' })
            .notNull(),
        deniedById: uuid('denied_by_id').references(() => users.id, { onDelete: 'set null' }),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('user_denied_permissions_user_id_permission_id_idx').on(table.userId, table.permissionId),
        index('user_denied_permissions_permission_id_idx').on(table.permissionId),
    ],
);
