import { sql } from 'drizzle-orm';
import { boolean, index, inet, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

// Tabela de Usuários
export const users = pgTable(
    'users',
    {
        id: uuid('id').defaultRandom().primaryKey(),

        // Dados Pessoais
        firstName: varchar('first_name', { length: 100 }).notNull(),
        lastName: varchar('last_name', { length: 100 }).notNull(),
        phone: varchar('phone', { length: 30 }),

        // Credenciais
        email: varchar('email', { length: 255 }).notNull().unique(),
        passwordHash: varchar('password_hash', { length: 255 }).notNull(),

        // Segurança Adicional Planejada (LGPD / Auth)
        isEmailConfirmed: boolean('is_email_confirmed').default(false).notNull(),
        isSuperUser: boolean('is_super_user').default(false).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        totpSecret: varchar('totp_secret', { length: 255 }), // Nulo se 2FA desativado
        isTwoFactorEnabled: boolean('is_two_factor_enabled').default(false).notNull(),
        tokensRevokedAt: timestamp('tokens_revoked_at', { withTimezone: true }),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
        lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    },
    (table) => [
        index('users_first_name_trgm_idx').using('gin', table.firstName.op('gin_trgm_ops')),
        index('users_last_name_trgm_idx').using('gin', table.lastName.op('gin_trgm_ops')),
        index('users_email_trgm_idx').using('gin', table.email.op('gin_trgm_ops')),
        index('users_created_at_idx').on(table.createdAt),
    ],
);

// Tabela de Tokens de Atualização (Sessões)
export const refreshTokens = pgTable(
    'refresh_tokens',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        hashedToken: varchar('hashed_token', { length: 255 }).notNull().unique(),

        // Relacionamento com a tabela users
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),

        // Controle de Rotação e Validade
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        isPersistent: boolean('is_persistent').default(true).notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),

        // Identificação
        ipAddress: inet('ip_address').notNull(),
        city: text('city'),
        region: text('region'),
        country: text('country'),
        browser: text('browser'),
        os: text('os'),
        deviceType: text('device_type'),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('refresh_tokens_user_id_idx').on(table.userId),
        index('refresh_tokens_expires_at_idx').on(table.expiresAt),
        index('refresh_tokens_revoked_at_idx').on(table.revokedAt),
        index('refresh_tokens_active_user_created_at_idx')
            .on(table.userId, table.createdAt)
            .where(sql`${table.revokedAt} IS NULL`),
    ],
);

// Tabela de Códigos de Recuperação 2FA (uso único, armazenados apenas como HMAC-SHA256)
export const userBackupCodes = pgTable(
    'user_backup_codes',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        codeHash: varchar('code_hash', { length: 255 }).notNull(),
        usedAt: timestamp('used_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('user_backup_codes_user_id_idx').on(table.userId),
        index('user_backup_codes_active_user_hash_idx')
            .on(table.userId, table.codeHash)
            .where(sql`${table.usedAt} IS NULL`),
    ],
);

// Tabela de Dispositivos Confiáveis (dispensa 2FA por 30 dias via cookie httpOnly dedicado)
export const trustedDevices = pgTable(
    'trusted_devices',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),
        lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
        ipAddress: inet('ip_address').notNull(),
        browser: text('browser'),
        os: text('os'),
        deviceType: text('device_type'),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('trusted_devices_user_id_idx').on(table.userId),
        index('trusted_devices_expires_at_idx').on(table.expiresAt),
        index('trusted_devices_revoked_at_idx').on(table.revokedAt),
        index('trusted_devices_active_user_created_at_idx')
            .on(table.userId, table.createdAt)
            .where(sql`${table.revokedAt} IS NULL`),
    ],
);

export const loginAttemptsStatus = pgEnum('login_attempt_status', ['success', 'fail']);
export const loginAttempts = pgTable(
    'login_attempts',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        status: loginAttemptsStatus('status').notNull(),
        ipAddress: inet('ip_address').notNull(),

        // Identificação
        email: varchar('email', { length: 255 }),
        userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
        city: text('city'),
        region: text('region'),
        country: text('country'),
        browser: text('browser'),
        os: text('os'),
        deviceType: text('device_type'),

        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('login_attempts_user_id_created_at_idx').on(table.userId, table.createdAt),
        index('login_attempts_created_at_idx').on(table.createdAt),
        index('login_attempts_email_idx').on(table.email),
    ],
);

export const departments = pgTable(
    'departments',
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

// Tabela de Registro de Consentimentos e Termos (LGPD Art. 8º & Art. 18, IX)
export const consentType = pgEnum('consent_type', ['terms_of_service', 'privacy_policy', 'marketing', 'data_processing']);
export const userConsents = pgTable(
    'user_consents',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        type: consentType('type').notNull(),
        version: varchar('version', { length: 50 }).notNull(),
        ipAddress: inet('ip_address').notNull(),
        userAgent: text('user_agent'),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }).defaultNow().notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),
    },
    (table) => [
        index('user_consents_user_id_type_idx').on(table.userId, table.type),
        uniqueIndex('user_consents_active_user_id_type_uidx')
            .on(table.userId, table.type)
            .where(sql`${table.revokedAt} IS NULL`),
    ],
);

// Tabela de Trilha de Auditoria LGPD (append-only, sem PII em metadata)
export const auditLogStatus = pgEnum('audit_log_status', ['success', 'failure']);
export const auditLogs = pgTable(
    'audit_logs',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
        action: varchar('action', { length: 100 }).notNull(),
        status: auditLogStatus('status').default('success').notNull(),
        entityType: varchar('entity_type', { length: 60 }).notNull(),
        entityId: uuid('entity_id'),
        subjectId: uuid('subject_id'),
        metadata: jsonb('metadata').$type<Record<string, unknown>>(),
        ipAddress: inet('ip_address'),
        userAgent: text('user_agent'),
        requestId: varchar('request_id', { length: 64 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('audit_logs_created_at_id_idx').on(table.createdAt, table.id),
        index('audit_logs_actor_id_created_at_idx').on(table.actorId, table.createdAt),
        index('audit_logs_entity_idx').on(table.entityType, table.entityId, table.createdAt),
        index('audit_logs_subject_id_created_at_idx').on(table.subjectId, table.createdAt),
        index('audit_logs_action_prefix_idx').on(table.action.op('varchar_pattern_ops')),
    ],
);

// Tabela de Fila de E-mails (Transactional Outbox no PostgreSQL)
export const mailOutboxStatus = pgEnum('mail_outbox_status', ['pending', 'processing', 'sent', 'dead']);
export const mailOutbox = pgTable(
    'mail_outbox',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        status: mailOutboxStatus('status').default('pending').notNull(),
        // Payload criptografado com AES-256-GCM; limpo (null) imediatamente após entrega (LGPD)
        encryptedPayload: text('encrypted_payload'),
        attempts: integer('attempts').default(0).notNull(),
        maxAttempts: integer('max_attempts').default(5).notNull(),
        scheduledFor: timestamp('scheduled_for', { withTimezone: true }).defaultNow().notNull(),
        lockedAt: timestamp('locked_at', { withTimezone: true }),
        lockedBy: varchar('locked_by', { length: 120 }),
        lastError: text('last_error'),
        sentAt: timestamp('sent_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('mail_outbox_pending_scheduled_idx')
            .on(table.scheduledFor, table.createdAt)
            .where(sql`${table.status} = 'pending'`),
        index('mail_outbox_processing_locked_at_idx')
            .on(table.lockedAt)
            .where(sql`${table.status} = 'processing'`),
        index('mail_outbox_finished_updated_at_idx')
            .on(table.updatedAt)
            .where(sql`${table.status} IN ('sent', 'dead')`),
        index('mail_outbox_created_at_idx').on(table.createdAt),
    ],
);
