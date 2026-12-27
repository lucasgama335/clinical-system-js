import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';
import { patients } from './patients.schema';
import { uploads } from './uploads.schema';

export const patientFileKind = pgEnum('patient_file_kind', ['image', 'pdf', 'docx']);

export type PatientFileKind = (typeof patientFileKind.enumValues)[number];

export const patientFiles = pgTable(
    'patient_files',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        uploadId: uuid('upload_id')
            .notNull()
            .references(() => uploads.id, { onDelete: 'restrict' }),
        title: varchar('title', { length: 200 }),
        description: varchar('description', { length: 1000 }),
        originalFilename: varchar('original_filename', { length: 255 }).notNull(),
        mimeType: varchar('mime_type', { length: 100 }).notNull(),
        kind: patientFileKind('kind').notNull(),
        sizeBytes: integer('size_bytes').notNull(),
        uploadedById: uuid('uploaded_by_id').references(() => users.id, { onDelete: 'set null' }),
        uploadedByName: varchar('uploaded_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_files_upload_id_uidx').on(table.uploadId),
        index('patient_files_patient_created_id_idx').on(table.patientId, table.createdAt, table.id),
        index('patient_files_patient_kind_created_id_idx').on(table.patientId, table.kind, table.createdAt, table.id),
        index('patient_files_uploaded_by_id_idx').on(table.uploadedById),
        check('patient_files_size_bytes_check', sql`${table.sizeBytes} > 0`),
    ],
);
