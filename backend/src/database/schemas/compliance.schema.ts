import { sql } from 'drizzle-orm';
import { index, inet, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';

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
