import { sql } from 'drizzle-orm';
import { boolean, date, index, inet, pgEnum, pgTable, text, timestamp, uuid, varchar, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { uploads } from './uploads.schema';

export const userDefaultDashboard = pgEnum('user_default_dashboard', ['professional', 'administrative']);

// Tabela de Usuários
export const users = pgTable(
    'users',
    {
        id: uuid('id').defaultRandom().primaryKey(),

        // Dados Pessoais
        firstName: varchar('first_name', { length: 100 }).notNull(),
        lastName: varchar('last_name', { length: 100 }).notNull(),
        phone: varchar('phone', { length: 30 }),
        birthDate: date('birth_date'),
        avatarUploadId: uuid('avatar_upload_id')
            .unique()
            .references((): AnyPgColumn => uploads.id, { onDelete: 'set null' }),
        professionalCouncilType: varchar('professional_council_type', { length: 20 }),
        professionalCouncilState: varchar('professional_council_state', { length: 2 }),
        professionalCouncilNumber: varchar('professional_council_number', { length: 30 }),
        professionalRqe: varchar('professional_rqe', { length: 30 }),
        professionalCouncilDocumentUploadId: uuid('professional_council_document_upload_id')
            .unique()
            .references((): AnyPgColumn => uploads.id, { onDelete: 'set null' }),

        // Credenciais
        email: varchar('email', { length: 255 }).notNull().unique(),
        passwordHash: varchar('password_hash', { length: 255 }).notNull(),

        // Segurança Adicional Planejada (LGPD / Auth)
        isEmailConfirmed: boolean('is_email_confirmed').default(false).notNull(),
        isSuperUser: boolean('is_super_user').default(false).notNull(),
        isActive: boolean('is_active').default(true).notNull(),
        // Dashboard escolhida pelo usuário para abrir o sistema (quando aplicável)
        defaultDashboard: userDefaultDashboard('default_dashboard').default('professional').notNull(),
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
        index('users_birth_month_day_idx')
            .on(sql`EXTRACT(MONTH FROM ${table.birthDate})`, sql`EXTRACT(DAY FROM ${table.birthDate})`)
            .where(sql`${table.isActive} = true AND ${table.birthDate} IS NOT NULL`),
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
