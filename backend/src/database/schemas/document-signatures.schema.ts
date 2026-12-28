import { sql } from 'drizzle-orm';
import { boolean, check, index, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';
import { patientBudgetContracts } from './budgets.schema';
import { patientClinicalEvolutions, patientDocuments, patients } from './patients.schema';
import { uploads } from './uploads.schema';

export const documentSignatureTargetType = pgEnum('document_signature_target_type', ['clinical_evolution', 'patient_document', 'budget_contract']);

export const documentSignatureMethod = pgEnum('document_signature_method', ['autentique', 'upload']);

export const documentSignatureStatus = pgEnum('document_signature_status', ['creating', 'pending', 'partially_signed', 'signed', 'rejected', 'expired', 'failed', 'cancelled']);

export const documentSignatureSignerRole = pgEnum('document_signature_signer_role', ['patient', 'guardian', 'professional']);

export const documentSignatureSignerStatus = pgEnum('document_signature_signer_status', ['pending', 'viewed', 'signed', 'rejected', 'failed']);

export const documentSignatureRequests = pgTable(
    'document_signature_requests',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        targetType: documentSignatureTargetType('target_type').notNull(),
        clinicalEvolutionId: uuid('clinical_evolution_id').references(() => patientClinicalEvolutions.id, { onDelete: 'cascade' }),
        patientDocumentId: uuid('patient_document_id').references(() => patientDocuments.id, { onDelete: 'cascade' }),
        budgetContractId: uuid('budget_contract_id').references(() => patientBudgetContracts.id, { onDelete: 'cascade' }),
        documentType: varchar('document_type', { length: 40 }).notNull(),
        method: documentSignatureMethod('method').notNull(),
        status: documentSignatureStatus('status').default('creating').notNull(),
        title: varchar('title', { length: 255 }).notNull(),
        originalFilename: varchar('original_filename', { length: 255 }).notNull(),
        autentiqueDocumentId: varchar('autentique_document_id', { length: 255 }),
        autentiqueSandbox: boolean('autentique_sandbox').default(false).notNull(),
        originalPdfUploadId: uuid('original_pdf_upload_id').references(() => uploads.id, { onDelete: 'set null' }),
        signedFileUploadId: uuid('signed_file_upload_id').references(() => uploads.id, { onDelete: 'set null' }),
        certificateFileUploadId: uuid('certificate_file_upload_id').references(() => uploads.id, { onDelete: 'set null' }),
        signedAt: timestamp('signed_at', { withTimezone: true }),
        lastError: varchar('last_error', { length: 1000 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('document_signature_requests_patient_created_idx').on(table.patientId, table.createdAt),
        index('document_signature_requests_document_idx').on(table.patientDocumentId),
        index('document_signature_requests_evolution_idx').on(table.clinicalEvolutionId),
        index('document_signature_requests_budget_contract_idx').on(table.budgetContractId),
        uniqueIndex('document_signature_requests_autentique_document_uidx')
            .on(table.autentiqueDocumentId)
            .where(sql`${table.autentiqueDocumentId} IS NOT NULL`),
        uniqueIndex('document_signature_requests_active_document_uidx')
            .on(table.patientDocumentId)
            .where(sql`${table.patientDocumentId} IS NOT NULL AND ${table.status} IN ('creating', 'pending', 'partially_signed')`),
        uniqueIndex('document_signature_requests_active_evolution_uidx')
            .on(table.clinicalEvolutionId)
            .where(sql`${table.clinicalEvolutionId} IS NOT NULL AND ${table.status} IN ('creating', 'pending', 'partially_signed')`),
        uniqueIndex('document_signature_requests_active_budget_contract_uidx')
            .on(table.budgetContractId)
            .where(sql`${table.budgetContractId} IS NOT NULL AND ${table.status} IN ('creating', 'pending', 'partially_signed')`),
        check(
            'document_signature_requests_target_check',
            sql`(${table.targetType}::text = 'clinical_evolution' AND ${table.clinicalEvolutionId} IS NOT NULL AND ${table.patientDocumentId} IS NULL AND ${table.budgetContractId} IS NULL) OR (${table.targetType}::text = 'patient_document' AND ${table.patientDocumentId} IS NOT NULL AND ${table.clinicalEvolutionId} IS NULL AND ${table.budgetContractId} IS NULL) OR (${table.targetType}::text = 'budget_contract' AND ${table.budgetContractId} IS NOT NULL AND ${table.clinicalEvolutionId} IS NULL AND ${table.patientDocumentId} IS NULL)`,
        ),
    ],
);

export const documentSignatureSigners = pgTable(
    'document_signature_signers',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        requestId: uuid('request_id')
            .notNull()
            .references(() => documentSignatureRequests.id, { onDelete: 'cascade' }),
        role: documentSignatureSignerRole('role').notNull(),
        name: varchar('name', { length: 200 }).notNull(),
        phone: varchar('phone', { length: 30 }),
        phoneLast4: varchar('phone_last4', { length: 4 }),
        professionalUserId: uuid('professional_user_id').references(() => users.id, { onDelete: 'set null' }),
        autentiqueSignaturePublicId: varchar('autentique_signature_public_id', { length: 255 }),
        signatureUrl: varchar('signature_url', { length: 1000 }),
        status: documentSignatureSignerStatus('status').default('pending').notNull(),
        sentAt: timestamp('sent_at', { withTimezone: true }),
        viewedAt: timestamp('viewed_at', { withTimezone: true }),
        signedAt: timestamp('signed_at', { withTimezone: true }),
        rejectedAt: timestamp('rejected_at', { withTimezone: true }),
        rejectionReason: varchar('rejection_reason', { length: 500 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('document_signature_signers_request_idx').on(table.requestId),
        uniqueIndex('document_signature_signers_autentique_public_uidx')
            .on(table.autentiqueSignaturePublicId)
            .where(sql`${table.autentiqueSignaturePublicId} IS NOT NULL`),
    ],
);

export const documentSignatureWebhookEvents = pgTable(
    'document_signature_webhook_events',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        eventId: varchar('event_id', { length: 255 }).notNull(),
        eventType: varchar('event_type', { length: 100 }).notNull(),
        autentiqueDocumentId: varchar('autentique_document_id', { length: 255 }),
        requestId: uuid('request_id').references(() => documentSignatureRequests.id, { onDelete: 'set null' }),
        payload: jsonb('payload').$type<Record<string, unknown>>(),
        processedAt: timestamp('processed_at', { withTimezone: true }),
        processingError: varchar('processing_error', { length: 1000 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('document_signature_webhook_events_event_uidx').on(table.eventId),
        index('document_signature_webhook_events_document_idx').on(table.autentiqueDocumentId),
    ],
);
