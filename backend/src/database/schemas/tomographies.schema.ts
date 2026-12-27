import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';
import { patients } from './patients.schema';
import { uploadStorageDriver } from './uploads.schema';

export type PatientTomographyAnnotationPointJson = [number, number, number];

export type PatientTomographyAnnotationViewJson = 'stack' | 'axial' | 'sagittal' | 'coronal';

interface PatientTomographyAnnotationBaseJson {
    id: string;
    seriesId: string;
    view: PatientTomographyAnnotationViewJson;
    sliceIndex: number;
    color: string;
    lineWidth: number;
}

export type PatientTomographyAnnotationJson =
    | (PatientTomographyAnnotationBaseJson & {
          tool: 'pen';
          points: PatientTomographyAnnotationPointJson[];
      })
    | (PatientTomographyAnnotationBaseJson & {
          tool: 'rect' | 'ellipse' | 'arrow';
          start: PatientTomographyAnnotationPointJson;
          end: PatientTomographyAnnotationPointJson;
      })
    | (PatientTomographyAnnotationBaseJson & {
          tool: 'text';
          point: PatientTomographyAnnotationPointJson;
          text: string;
          fontSize: number;
      });

export const patientTomographyImportStatus = pgEnum('patient_tomography_import_status', [
    'pending_upload',
    'queued',
    'processing',
    'completed',
    'failed',
    'cancelled',
]);

export const patientTomographies = pgTable(
    'patient_tomographies',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        studyInstanceUid: varchar('study_instance_uid', { length: 64 }).notNull(),
        title: varchar('title', { length: 200 }).default('Tomografia').notNull(),
        description: varchar('description', { length: 255 }),
        modality: varchar('modality', { length: 16 }),
        studyDate: date('study_date'),
        bodyPartExamined: varchar('body_part_examined', { length: 64 }),
        dicomPatientName: varchar('dicom_patient_name', { length: 255 }),
        dicomPatientId: varchar('dicom_patient_id', { length: 64 }),
        hasPatientDataMismatch: boolean('has_patient_data_mismatch').default(false).notNull(),
        seriesCount: integer('series_count').default(0).notNull(),
        instanceCount: integer('instance_count').default(0).notNull(),
        totalSizeBytes: bigint('total_size_bytes', { mode: 'number' }).default(0).notNull(),
        annotations: jsonb('annotations').$type<PatientTomographyAnnotationJson[]>().default([]).notNull(),
        uploadedById: uuid('uploaded_by_id').references(() => users.id, { onDelete: 'set null' }),
        uploadedByName: varchar('uploaded_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_tomographies_patient_study_uidx').on(table.patientId, table.studyInstanceUid),
        index('patient_tomographies_patient_study_date_id_idx').on(table.patientId, table.studyDate, table.createdAt, table.id),
        index('patient_tomographies_uploaded_by_id_idx').on(table.uploadedById),
        check('patient_tomographies_counts_check', sql`${table.seriesCount} >= 0 AND ${table.instanceCount} >= 0 AND ${table.totalSizeBytes} >= 0`),
    ],
);

export const patientTomographySeries = pgTable(
    'patient_tomography_series',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        tomographyId: uuid('tomography_id')
            .notNull()
            .references(() => patientTomographies.id, { onDelete: 'cascade' }),
        seriesInstanceUid: varchar('series_instance_uid', { length: 64 }).notNull(),
        description: varchar('description', { length: 255 }),
        protocolName: varchar('protocol_name', { length: 255 }),
        modality: varchar('modality', { length: 16 }),
        seriesNumber: integer('series_number'),
        bodyPartExamined: varchar('body_part_examined', { length: 64 }),
        sliceThickness: doublePrecision('slice_thickness'),
        rows: integer('rows'),
        columns: integer('columns'),
        instanceCount: integer('instance_count').default(0).notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_tomography_series_tomography_uid_uidx').on(table.tomographyId, table.seriesInstanceUid),
        index('patient_tomography_series_tomography_number_idx').on(table.tomographyId, table.seriesNumber, table.id),
        check('patient_tomography_series_instance_count_check', sql`${table.instanceCount} >= 0`),
    ],
);

export const patientTomographyInstances = pgTable(
    'patient_tomography_instances',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        seriesId: uuid('series_id')
            .notNull()
            .references(() => patientTomographySeries.id, { onDelete: 'cascade' }),
        sopInstanceUid: varchar('sop_instance_uid', { length: 64 }).notNull(),
        instanceNumber: integer('instance_number'),
        imagePositionPatient: jsonb('image_position_patient').$type<number[] | null>(),
        storageDriver: uploadStorageDriver('storage_driver').notNull(),
        storageKey: varchar('storage_key', { length: 512 }).notNull().unique(),
        sizeBytes: integer('size_bytes').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_tomography_instances_series_sop_uidx').on(table.seriesId, table.sopInstanceUid),
        index('patient_tomography_instances_series_number_idx').on(table.seriesId, table.instanceNumber, table.id),
        check('patient_tomography_instances_size_bytes_check', sql`${table.sizeBytes} > 0`),
    ],
);

export const patientTomographyImports = pgTable(
    'patient_tomography_imports',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        status: patientTomographyImportStatus('status').default('pending_upload').notNull(),
        title: varchar('title', { length: 200 }).default('Tomografia').notNull(),
        originalFilename: varchar('original_filename', { length: 255 }).notNull(),
        archiveStorageDriver: uploadStorageDriver('archive_storage_driver'),
        archiveStorageKey: varchar('archive_storage_key', { length: 512 }),
        archiveSizeBytes: bigint('archive_size_bytes', { mode: 'number' }),
        requestedById: uuid('requested_by_id').references(() => users.id, { onDelete: 'set null' }),
        errorCode: varchar('error_code', { length: 80 }),
        errorMessage: varchar('error_message', { length: 500 }),
        resultSummary: jsonb('result_summary').$type<Record<string, unknown> | null>(),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        processingStartedAt: timestamp('processing_started_at', { withTimezone: true }),
        completedAt: timestamp('completed_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_tomography_imports_patient_created_idx').on(table.patientId, table.createdAt),
        index('patient_tomography_imports_status_created_idx').on(table.status, table.createdAt),
    ],
);

export const patientTomographyImportArtifacts = pgTable(
    'patient_tomography_import_artifacts',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        importId: uuid('import_id')
            .notNull()
            .references(() => patientTomographyImports.id, { onDelete: 'cascade' }),
        storageDriver: uploadStorageDriver('storage_driver').notNull(),
        storageKey: varchar('storage_key', { length: 512 }).notNull().unique(),
        sizeBytes: integer('size_bytes').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [index('patient_tomography_import_artifacts_import_idx').on(table.importId)],
);
