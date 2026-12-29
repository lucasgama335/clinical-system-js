import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { appointments } from './appointments.schema';
import { users } from './auth.schema';
import { patients } from './patients.schema';

export interface WhatsappBusinessHoursWindow {
    start: string;
    end: string;
}

export interface WhatsappBusinessHours {
    timezone: string;
    weekly: Record<string, WhatsappBusinessHoursWindow[]>;
    holidays: string[];
}

export interface WhatsappCampaignFilters {
    inactiveDaysMin?: number;
    inactiveDaysMax?: number;
    departmentIds?: string[];
    professionalIds?: string[];
    coverageTypes?: Array<'particular' | 'convenio'>;
    excludeWithFutureAppointment?: boolean;
}

export const DEFAULT_WHATSAPP_BUSINESS_HOURS: WhatsappBusinessHours = {
    timezone: 'America/Sao_Paulo',
    weekly: {
        '0': [],
        '1': [{ start: '08:00', end: '18:30' }],
        '2': [{ start: '08:00', end: '18:30' }],
        '3': [{ start: '08:00', end: '18:30' }],
        '4': [{ start: '08:00', end: '18:30' }],
        '5': [{ start: '08:00', end: '18:30' }],
        '6': [{ start: '08:00', end: '12:30' }],
    },
    holidays: [],
};

export const whatsappSessionStatus = pgEnum('whatsapp_session_status', ['disconnected', 'initializing', 'qr_ready', 'authenticated', 'ready', 'paused', 'error']);

export const whatsappDesiredState = pgEnum('whatsapp_desired_state', ['running', 'paused', 'logged_out']);

export const whatsappMessageCategory = pgEnum('whatsapp_message_category', ['alert', 'recommendation', 'recall']);

export const whatsappAutomationTrigger = pgEnum('whatsapp_automation_trigger', [
    'appointment_reminder_before',
    'appointment_completed_after',
    'appointment_created',
    'appointment_confirmation_before',
    'patient_birthday',
]);

export const whatsappCampaignStatus = pgEnum('whatsapp_campaign_status', ['draft', 'running', 'paused', 'completed', 'cancelled']);

export const whatsappOutboxStatus = pgEnum('whatsapp_outbox_status', ['pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped']);

export const whatsappSessions = pgTable(
    'whatsapp_sessions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        sessionKey: varchar('session_key', { length: 40 }).default('default').notNull(),
        // Escrito apenas pelo worker
        status: whatsappSessionStatus('status').default('disconnected').notNull(),
        // Escrito apenas pela API (comando desejado)
        desiredState: whatsappDesiredState('desired_state').default('paused').notNull(),
        qrCode: text('qr_code'),
        qrExpiresAt: timestamp('qr_expires_at', { withTimezone: true }),
        connectedPhoneLast4: varchar('connected_phone_last4', { length: 4 }),
        // null = sem limite próprio (ilimitado), respeitando apenas a trava diária do ambiente
        dailyLimit: integer('daily_limit').default(20),
        hourlyLimit: integer('hourly_limit').default(15).notNull(),
        dailyRecommendationLimit: integer('daily_recommendation_limit').default(25),
        dailyRecallLimit: integer('daily_recall_limit').default(30),
        minDelaySeconds: integer('min_delay_seconds').default(5).notNull(),
        maxDelaySeconds: integer('max_delay_seconds').default(10).notNull(),
        batchPauseEveryMin: integer('batch_pause_every_min').default(8).notNull(),
        batchPauseEveryMax: integer('batch_pause_every_max').default(12).notNull(),
        batchPauseMinutesMin: integer('batch_pause_minutes_min').default(8).notNull(),
        batchPauseMinutesMax: integer('batch_pause_minutes_max').default(15).notNull(),
        businessHours: jsonb('business_hours').$type<WhatsappBusinessHours>().default(DEFAULT_WHATSAPP_BUSINESS_HOURS).notNull(),
        footerText: varchar('footer_text', { length: 300 }),
        clinicDisplayName: varchar('clinic_display_name', { length: 120 }),
        clinicContactPhone: varchar('clinic_contact_phone', { length: 30 }),
        // Link de avaliação do Google usado pela automação de avaliação pós-consulta (variável {{link_avaliacao}})
        googleReviewUrl: varchar('google_review_url', { length: 500 }),
        passiveOptOutEnabled: boolean('passive_opt_out_enabled').default(true).notNull(),
        pausedAt: timestamp('paused_at', { withTimezone: true }),
        pausedReason: varchar('paused_reason', { length: 300 }),
        consecutiveFailures: integer('consecutive_failures').default(0).notNull(),
        lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
        lastReadyAt: timestamp('last_ready_at', { withTimezone: true }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('whatsapp_sessions_session_key_uidx').on(table.sessionKey),
        check('whatsapp_sessions_daily_limit_chk', sql`${table.dailyLimit} >= 0 AND ${table.dailyLimit} <= 1000`),
        check('whatsapp_sessions_hourly_limit_chk', sql`${table.hourlyLimit} >= 0 AND ${table.hourlyLimit} <= 30`),
        check('whatsapp_sessions_delays_chk', sql`${table.minDelaySeconds} >= 5 AND ${table.maxDelaySeconds} > ${table.minDelaySeconds}`),
        check('whatsapp_sessions_batch_every_chk', sql`${table.batchPauseEveryMin} >= 1 AND ${table.batchPauseEveryMax} >= ${table.batchPauseEveryMin}`),
        check('whatsapp_sessions_batch_minutes_chk', sql`${table.batchPauseMinutesMin} >= 1 AND ${table.batchPauseMinutesMax} >= ${table.batchPauseMinutesMin}`),
    ],
);

export const whatsappTemplates = pgTable(
    'whatsapp_templates',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        slug: varchar('slug', { length: 80 }).notNull(),
        name: varchar('name', { length: 120 }).notNull(),
        category: whatsappMessageCategory('category').notNull(),
        variants: jsonb('variants').$type<string[]>().default([]).notNull(),
        guardianVariants: jsonb('guardian_variants').$type<string[]>().default([]).notNull(),
        // Fallback por e-mail: só existe quando o template tem versão de e-mail equivalente
        emailSubject: varchar('email_subject', { length: 200 }),
        emailHtmlBody: text('email_html_body'),
        isActive: boolean('is_active').default(true).notNull(),
        isSystem: boolean('is_system').default(false).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('whatsapp_templates_slug_uidx').on(table.slug), index('whatsapp_templates_category_idx').on(table.category)],
);

export const whatsappAutomationRules = pgTable(
    'whatsapp_automation_rules',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 120 }).notNull(),
        category: whatsappMessageCategory('category').notNull(),
        trigger: whatsappAutomationTrigger('trigger').notNull(),
        offsetMinutes: integer('offset_minutes').notNull(),
        templateId: uuid('template_id')
            .notNull()
            .references(() => whatsappTemplates.id, { onDelete: 'restrict' }),
        departmentIds: jsonb('department_ids').$type<string[] | null>(),
        professionalIds: jsonb('professional_ids').$type<string[] | null>(),
        appointmentTypes: jsonb('appointment_types').$type<string[] | null>(),
        isActive: boolean('is_active').default(false).notNull(),
        // Automações padrão criadas pelo seed (não podem ser excluídas; podem ser editadas/desativadas)
        isSystem: boolean('is_system').default(false).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('whatsapp_automation_rules_active_trigger_idx')
            .on(table.trigger, table.category)
            .where(sql`${table.isActive} = true`),
        // 0 é permitido para gatilhos sem antecedência (aviso imediato e aniversário no próprio dia)
        check('whatsapp_automation_rules_offset_chk', sql`${table.offsetMinutes} >= 0`),
    ],
);

export const whatsappCampaigns = pgTable(
    'whatsapp_campaigns',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        name: varchar('name', { length: 120 }).notNull(),
        category: whatsappMessageCategory('category').notNull(),
        templateId: uuid('template_id')
            .notNull()
            .references(() => whatsappTemplates.id, { onDelete: 'restrict' }),
        filters: jsonb('filters').$type<WhatsappCampaignFilters>().default({}).notNull(),
        status: whatsappCampaignStatus('status').default('draft').notNull(),
        maxRecipients: integer('max_recipients').default(100).notNull(),
        totalTargeted: integer('total_targeted').default(0).notNull(),
        enqueuedCount: integer('enqueued_count').default(0).notNull(),
        sentCount: integer('sent_count').default(0).notNull(),
        deliveredCount: integer('delivered_count').default(0).notNull(),
        readCount: integer('read_count').default(0).notNull(),
        failedCount: integer('failed_count').default(0).notNull(),
        skippedCount: integer('skipped_count').default(0).notNull(),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        startedAt: timestamp('started_at', { withTimezone: true }),
        completedAt: timestamp('completed_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('whatsapp_campaigns_status_idx').on(table.status),
        check('whatsapp_campaigns_max_recipients_chk', sql`${table.maxRecipients} >= 1 AND ${table.maxRecipients} <= 300`),
        check('whatsapp_campaigns_category_chk', sql`${table.category} IN ('recommendation', 'recall')`),
    ],
);

export const whatsappOutbox = pgTable(
    'whatsapp_outbox',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
        appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
        campaignId: uuid('campaign_id').references(() => whatsappCampaigns.id, { onDelete: 'set null' }),
        automationRuleId: uuid('automation_rule_id').references(() => whatsappAutomationRules.id, { onDelete: 'set null' }),
        templateId: uuid('template_id').references(() => whatsappTemplates.id, { onDelete: 'set null' }),
        templateVariantIndex: smallint('template_variant_index'),
        category: whatsappMessageCategory('category').notNull(),
        priority: smallint('priority').default(1).notNull(),
        idempotencyKey: varchar('idempotency_key', { length: 160 }),
        status: whatsappOutboxStatus('status').default('pending').notNull(),
        recipientType: varchar('recipient_type', { length: 50 }).default('patient').notNull(),
        recipientPhoneLast4: varchar('recipient_phone_last4', { length: 4 }),
        // Usado apenas em mensagens avulsas/teste; apagado após o envio
        encryptedPayload: text('encrypted_payload'),
        waMessageId: varchar('wa_message_id', { length: 128 }),
        attempts: integer('attempts').default(0).notNull(),
        maxAttempts: integer('max_attempts').default(3).notNull(),
        scheduledFor: timestamp('scheduled_for', { withTimezone: true }).defaultNow().notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        lockedAt: timestamp('locked_at', { withTimezone: true }),
        lockedBy: varchar('locked_by', { length: 120 }),
        lastError: text('last_error'),
        skipReason: varchar('skip_reason', { length: 60 }),
        // Fallback por e-mail (somente lembretes/recomendações com versão de e-mail)
        fallbackEmailEnqueuedAt: timestamp('fallback_email_enqueued_at', { withTimezone: true }),
        fallbackEmailReason: varchar('fallback_email_reason', { length: 60 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        sentAt: timestamp('sent_at', { withTimezone: true }),
        deliveredAt: timestamp('delivered_at', { withTimezone: true }),
        readAt: timestamp('read_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('whatsapp_outbox_idempotency_key_uidx')
            .on(table.idempotencyKey)
            .where(sql`${table.idempotencyKey} IS NOT NULL`),
        index('whatsapp_outbox_pending_priority_idx')
            .on(table.priority, table.scheduledFor, table.createdAt)
            .where(sql`${table.status} = 'pending'`),
        index('whatsapp_outbox_processing_locked_idx')
            .on(table.lockedAt)
            .where(sql`${table.status} = 'processing'`),
        index('whatsapp_outbox_wa_message_id_idx')
            .on(table.waMessageId)
            .where(sql`${table.waMessageId} IS NOT NULL`),
        index('whatsapp_outbox_sent_at_idx')
            .on(table.sentAt, table.category)
            .where(sql`${table.sentAt} IS NOT NULL`),
        index('whatsapp_outbox_patient_created_idx').on(table.patientId, table.createdAt),
        index('whatsapp_outbox_created_at_id_idx').on(table.createdAt, table.id),
        index('whatsapp_outbox_appointment_pending_idx')
            .on(table.appointmentId)
            .where(sql`${table.status} = 'pending'`),
        index('whatsapp_outbox_campaign_status_idx').on(table.campaignId, table.status),
        index('whatsapp_outbox_finished_updated_idx')
            .on(table.updatedAt)
            .where(sql`${table.status} IN ('sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped')`),
    ],
);
