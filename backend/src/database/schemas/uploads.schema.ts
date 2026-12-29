import { sql } from 'drizzle-orm';
import { type AnyPgColumn, check, index, integer, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';

export const uploadStatus = pgEnum('upload_status', ['pending', 'ready', 'claimed', 'deleted']);

export const uploadStorageDriver = pgEnum('upload_storage_driver', ['local', 's3']);

export const uploadPurpose = pgEnum('upload_purpose', ['user_avatar', 'patient_avatar', 'document_signature_file', 'patient_file', 'budget_contract_file', 'professional_council_document']);

export const uploads = pgTable(
    'uploads',
    {
        id: uuid('id').defaultRandom().primaryKey(),

        purpose: uploadPurpose('purpose').notNull(),
        status: uploadStatus('status').default('pending').notNull(),

        storageDriver: uploadStorageDriver('storage_driver').notNull(),
        storageKey: varchar('storage_key', { length: 512 }).notNull().unique(),

        originalFilename: varchar('original_filename', { length: 255 }).notNull(),
        mimeType: varchar('mime_type', { length: 100 }).notNull(),
        sizeBytes: integer('size_bytes').notNull(),
        sha256: varchar('sha256', { length: 64 }),

        uploadedById: uuid('uploaded_by_id').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),

        ownerEntityType: varchar('owner_entity_type', { length: 50 }),
        ownerEntityId: uuid('owner_entity_id'),

        expiresAt: timestamp('expires_at', { withTimezone: true }),
        claimedAt: timestamp('claimed_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        index('uploads_status_expires_at_idx').on(table.status, table.expiresAt),
        index('uploads_owner_entity_idx').on(table.ownerEntityType, table.ownerEntityId),
        index('uploads_uploaded_by_id_idx').on(table.uploadedById),
        check('uploads_size_bytes_positive_check', sql`${table.sizeBytes} > 0`),
        check('uploads_owner_pair_check', sql`(${table.ownerEntityType} IS NULL) = (${table.ownerEntityId} IS NULL)`),
    ],
);
