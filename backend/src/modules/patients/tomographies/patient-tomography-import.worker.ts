import type { IStorageProvider } from '@/common/infra/providers/storage/storage.provider';
import { logger } from '@/common/utils/logger';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import crypto from 'node:crypto';
import * as unzipper from 'unzipper';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { IPatientActivityTracker, noopPatientActivityTracker } from '../shared/patient-activity-tracker';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { hasDicomPatientDataMismatch, hasDicomPreamble, parseDicomInstanceMetadata } from './patient-tomography-dicom';
import { IPatientTomographiesRepository } from './patient-tomographies.repository';
import {
    ParsedTomographyInstanceInput,
    ParsedTomographySeriesInput,
    ParsedTomographyStudyInput,
    PatientTomographyImportRecord,
    TomographyStorageDriver,
} from './patient-tomographies.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';
const STALE_PROCESSING_TIMEOUT_MS = 60 * 60 * 1000;
const EXPIRED_CLEANUP_BATCH_SIZE = 20;

class TomographyImportFatalError extends Error {
    constructor(
        public readonly code: string,
        message: string,
    ) {
        super(message);
        this.name = 'TomographyImportFatalError';
    }
}

interface ImportWorkerConfig {
    maxUncompressedBytes: number;
    maxArchiveFiles: number;
    maxEntryBytes: number;
    pollIntervalMs: number;
}

export interface PatientTomographyImportWorkerDeps {
    repository: IPatientTomographiesRepository;
    storageProvider: IStorageProvider;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    usersRepository?: Pick<IUsersRepository, 'findById'>;
    auditLogger?: IAuditLogger;
    timelineRecorder?: IPatientTimelineRecorder;
    patientActivityTracker?: IPatientActivityTracker;
    config: ImportWorkerConfig;
}

export interface PatientTomographyImportWorkerHandle {
    stop(): void;
    waitForCurrentRun(): Promise<void>;
    runOnce(): Promise<void>;
}

interface StudyBucket {
    studyInstanceUid: string;
    description: string | null;
    modality: string | null;
    studyDate: string | null;
    bodyPartExamined: string | null;
    dicomPatientName: string | null;
    dicomPatientId: string | null;
    hasPatientDataMismatch: boolean;
    series: Map<string, SeriesBucket>;
}

interface SeriesBucket {
    seriesInstanceUid: string;
    description: string | null;
    protocolName: string | null;
    modality: string | null;
    seriesNumber: number | null;
    bodyPartExamined: string | null;
    sliceThickness: number | null;
    rows: number | null;
    columns: number | null;
    instances: ParsedTomographyInstanceInput[];
}

interface StoredArtifact {
    storageDriver: TomographyStorageDriver;
    storageKey: string;
}

function isIgnoredZipEntry(entryPath: string): boolean {
    const normalized = entryPath.replace(/\\/g, '/');
    const segments = normalized.split('/').filter(Boolean);
    if (segments.length === 0) return true;
    if (segments.some((segment) => segment === '__MACOSX' || segment === '.DS_Store')) return true;
    const fileName = segments[segments.length - 1]?.toUpperCase() ?? '';
    return fileName === 'DICOMDIR' || fileName === 'THUMBS.DB';
}

async function readEntryBuffer(
    entry: unzipper.Entry,
    limits: { maxEntryBytes: number; maxUncompressedBytes: number; totalUncompressed: number },
): Promise<{ buffer: Buffer; totalUncompressed: number }> {
    const chunks: Buffer[] = [];
    let entryBytes = 0;
    let totalUncompressed = limits.totalUncompressed;

    const onEntryError = () => undefined;
    entry.on('error', onEntryError);

    try {
        for await (const chunk of entry as AsyncIterable<Buffer | Uint8Array | string>) {
            const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            entryBytes += bufferChunk.byteLength;
            totalUncompressed += bufferChunk.byteLength;
            if (entryBytes > limits.maxEntryBytes) {
                throw new TomographyImportFatalError('DICOM_ENTRY_TOO_LARGE', 'Um arquivo DICOM excede o tamanho máximo permitido por arquivo.');
            }
            if (totalUncompressed > limits.maxUncompressedBytes) {
                throw new TomographyImportFatalError('ARCHIVE_UNCOMPRESSED_TOO_LARGE', 'O conteúdo descompactado excede o limite máximo permitido.');
            }
            chunks.push(bufferChunk);
        }
    } finally {
        if (!entry.destroyed) {
            entry.destroy();
        }
        entry.removeListener('error', onEntryError);
    }

    return { buffer: Buffer.concat(chunks, entryBytes), totalUncompressed };
}

async function drainEntryBounded(
    entry: unzipper.Entry,
    limits: { maxEntryBytes: number; maxUncompressedBytes: number; totalUncompressed: number },
): Promise<number> {
    let entryBytes = 0;
    let totalUncompressed = limits.totalUncompressed;

    const onEntryError = () => undefined;
    entry.on('error', onEntryError);

    try {
        for await (const chunk of entry as AsyncIterable<Buffer | Uint8Array | string>) {
            const chunkLen = Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(chunk);
            entryBytes += chunkLen;
            totalUncompressed += chunkLen;
            if (entryBytes > limits.maxEntryBytes) {
                throw new TomographyImportFatalError('DICOM_ENTRY_TOO_LARGE', 'Um arquivo ignorado no pacote excede o tamanho máximo permitido.');
            }
            if (totalUncompressed > limits.maxUncompressedBytes) {
                throw new TomographyImportFatalError('ARCHIVE_UNCOMPRESSED_TOO_LARGE', 'O conteúdo descompactado excede o limite máximo permitido.');
            }
        }
    } catch (error) {
        if (error instanceof TomographyImportFatalError) {
            throw error;
        }
        return totalUncompressed;
    } finally {
        if (!entry.destroyed) {
            entry.destroy();
        }
        entry.removeListener('error', onEntryError);
    }

    return totalUncompressed;
}

async function deleteObjectBestEffort(storageProvider: IStorageProvider, storageDriver: string, storageKey: string): Promise<void> {
    if (storageDriver !== storageProvider.driver) {
        return;
    }
    try {
        await storageProvider.deleteObject(storageKey);
    } catch (error) {
        logger.warn({ err: error }, '[TomographyImport] Falha ao remover objeto do armazenamento.');
    }
}

async function cleanupArtifacts(deps: PatientTomographyImportWorkerDeps, importRecord: PatientTomographyImportRecord, extraArtifacts: StoredArtifact[]): Promise<void> {
    const artifacts = await deps.repository.listImportArtifacts(importRecord.id).catch(() => []);
    const seen = new Set<string>();
    const refs: StoredArtifact[] = [...extraArtifacts];
    for (const artifact of artifacts) {
        refs.push({ storageDriver: artifact.storageDriver, storageKey: artifact.storageKey });
    }
    for (const ref of refs) {
        if (seen.has(ref.storageKey)) continue;
        seen.add(ref.storageKey);
        await deleteObjectBestEffort(deps.storageProvider, ref.storageDriver, ref.storageKey);
    }
    await deps.repository.deleteImportArtifacts(importRecord.id).catch(() => undefined);
    if (importRecord.archiveStorageKey && importRecord.archiveStorageDriver) {
        await deleteObjectBestEffort(deps.storageProvider, importRecord.archiveStorageDriver, importRecord.archiveStorageKey);
    }
}

function mergeStudyBucket(studyBuckets: Map<string, StudyBucket>, parsed: ReturnType<typeof parseDicomInstanceMetadata>, hasMismatch: boolean, instance: ParsedTomographyInstanceInput): void {
    let study = studyBuckets.get(parsed.studyInstanceUid);
    if (!study) {
        study = {
            studyInstanceUid: parsed.studyInstanceUid,
            description: parsed.studyDescription,
            modality: parsed.modality,
            studyDate: parsed.studyDate,
            bodyPartExamined: parsed.bodyPartExamined,
            dicomPatientName: parsed.dicomPatientName,
            dicomPatientId: parsed.dicomPatientId,
            hasPatientDataMismatch: hasMismatch,
            series: new Map(),
        };
        studyBuckets.set(parsed.studyInstanceUid, study);
    } else {
        study.description = study.description ?? parsed.studyDescription;
        study.modality = study.modality ?? parsed.modality;
        study.studyDate = study.studyDate ?? parsed.studyDate;
        study.bodyPartExamined = study.bodyPartExamined ?? parsed.bodyPartExamined;
        study.dicomPatientName = study.dicomPatientName ?? parsed.dicomPatientName;
        study.dicomPatientId = study.dicomPatientId ?? parsed.dicomPatientId;
        study.hasPatientDataMismatch = study.hasPatientDataMismatch || hasMismatch;
    }

    let series = study.series.get(parsed.seriesInstanceUid);
    if (!series) {
        series = {
            seriesInstanceUid: parsed.seriesInstanceUid,
            description: parsed.seriesDescription,
            protocolName: parsed.protocolName,
            modality: parsed.modality,
            seriesNumber: parsed.seriesNumber,
            bodyPartExamined: parsed.bodyPartExamined,
            sliceThickness: parsed.sliceThickness,
            rows: parsed.rows,
            columns: parsed.columns,
            instances: [],
        };
        study.series.set(parsed.seriesInstanceUid, series);
    } else {
        series.description = series.description ?? parsed.seriesDescription;
        series.protocolName = series.protocolName ?? parsed.protocolName;
        series.modality = series.modality ?? parsed.modality;
        series.seriesNumber = series.seriesNumber ?? parsed.seriesNumber;
        series.bodyPartExamined = series.bodyPartExamined ?? parsed.bodyPartExamined;
        series.sliceThickness = series.sliceThickness ?? parsed.sliceThickness;
        series.rows = series.rows ?? parsed.rows;
        series.columns = series.columns ?? parsed.columns;
    }
    series.instances.push(instance);
}

function toParsedStudies(studyBuckets: Map<string, StudyBucket>, title: string): ParsedTomographyStudyInput[] {
    const normalizedTitle = title.trim().slice(0, 200) || 'Tomografia';
    return [...studyBuckets.values()].map((study) => ({
        studyInstanceUid: study.studyInstanceUid,
        title: normalizedTitle,
        description: study.description ?? 'Tomografia',
        modality: study.modality,
        studyDate: study.studyDate,
        bodyPartExamined: study.bodyPartExamined,
        dicomPatientName: study.dicomPatientName,
        dicomPatientId: study.dicomPatientId,
        hasPatientDataMismatch: study.hasPatientDataMismatch,
        series: [...study.series.values()].map<SerializedSeries>( (series) => ({
            seriesInstanceUid: series.seriesInstanceUid,
            description: series.description,
            protocolName: series.protocolName,
            modality: series.modality,
            seriesNumber: series.seriesNumber,
            bodyPartExamined: series.bodyPartExamined,
            sliceThickness: series.sliceThickness,
            rows: series.rows,
            columns: series.columns,
            instances: series.instances,
        })),
    }));
}

type SerializedSeries = ParsedTomographySeriesInput;

export async function processPatientTomographyImport(
    deps: PatientTomographyImportWorkerDeps,
    importRecord: PatientTomographyImportRecord,
): Promise<PatientTomographyImportRecord | null> {
    const auditLogger = deps.auditLogger ?? noopAuditLogger;
    const timelineRecorder = deps.timelineRecorder ?? noopPatientTimelineRecorder;
    const activityTracker = deps.patientActivityTracker ?? noopPatientActivityTracker;
    const storedArtifacts: StoredArtifact[] = [];

    if (importRecord.archiveStorageDriver !== deps.storageProvider.driver || !importRecord.archiveStorageKey) {
        return deps.repository.markImportFailed(importRecord.id, 'ARCHIVE_DRIVER_MISMATCH', 'O armazenamento do arquivo importado não está disponível.');
    }

    try {
        const patient = await deps.patientsRepository.findById(importRecord.patientId);
        if (!patient) {
            throw new TomographyImportFatalError('PATIENT_NOT_FOUND', 'Paciente não encontrado.');
        }

        const archive = await deps.storageProvider.getObjectStream(importRecord.archiveStorageKey);
        if (!archive) {
            throw new TomographyImportFatalError('ARCHIVE_NOT_FOUND', 'Arquivo compactado não encontrado no armazenamento.');
        }

        const parser = unzipper.Parse({ forceStream: true });
        let streamError: unknown = null;
        const onArchiveError = (error: unknown) => {
            streamError = error;
            if (!parser.destroyed) {
                parser.destroy(error instanceof Error ? error : new Error(String(error)));
            }
        };
        const onParserError = (error: unknown) => {
            streamError = error;
        };
        archive.stream.on('error', onArchiveError);
        parser.on('error', onParserError);
        archive.stream.pipe(parser);

        const studyBuckets = new Map<string, StudyBucket>();
        let entryCount = 0;
        let validImages = 0;
        let skippedEntries = 0;
        let invalidDicomFiles = 0;
        let totalUncompressed = 0;

        try {
            for await (const rawEntry of parser) {
                const entry = rawEntry as unzipper.Entry;
                entryCount += 1;
                if (entryCount > deps.config.maxArchiveFiles) {
                    if (!entry.destroyed) entry.destroy();
                    throw new TomographyImportFatalError('ARCHIVE_TOO_MANY_FILES', 'O arquivo compactado contém arquivos demais.');
                }

                const entryPath = entry.path ?? '';
                if (entry.type !== 'File' || isIgnoredZipEntry(entryPath)) {
                    skippedEntries += 1;
                    totalUncompressed = await drainEntryBounded(entry, {
                        maxEntryBytes: deps.config.maxEntryBytes,
                        maxUncompressedBytes: deps.config.maxUncompressedBytes,
                        totalUncompressed,
                    });
                    continue;
                }

                const { buffer, totalUncompressed: nextTotal } = await readEntryBuffer(entry, {
                    maxEntryBytes: deps.config.maxEntryBytes,
                    maxUncompressedBytes: deps.config.maxUncompressedBytes,
                    totalUncompressed,
                });
                totalUncompressed = nextTotal;

                if (!hasDicomPreamble(buffer)) {
                    skippedEntries += 1;
                    continue;
                }

                let parsed: ReturnType<typeof parseDicomInstanceMetadata>;
                try {
                    parsed = parseDicomInstanceMetadata(buffer);
                } catch {
                    invalidDicomFiles += 1;
                    continue;
                }

                const storageKey = `patient-tomography/${patient.id}/${importRecord.id}/${crypto.randomUUID()}.dcm`;
                await deps.storageProvider.putObject(storageKey, buffer, 'application/dicom');
                const artifact = { storageDriver: deps.storageProvider.driver, storageKey };
                storedArtifacts.push(artifact);
                await deps.repository.addImportArtifact(importRecord.id, artifact.storageDriver, artifact.storageKey, buffer.byteLength);

                const mismatch = hasDicomPatientDataMismatch(patient, parsed.dicomPatientName, parsed.dicomPatientId);
                const instance: ParsedTomographyInstanceInput = {
                    sopInstanceUid: parsed.sopInstanceUid,
                    instanceNumber: parsed.instanceNumber,
                    imagePositionPatient: parsed.imagePositionPatient,
                    storageDriver: artifact.storageDriver,
                    storageKey: artifact.storageKey,
                    sizeBytes: buffer.byteLength,
                };
                mergeStudyBucket(studyBuckets, parsed, mismatch, instance);
                validImages += 1;

                // Yield to the event loop between slices so large imports do not starve HTTP requests.
                await new Promise<void>((resolve) => setImmediate(resolve));
            }
            if (streamError) {
                throw streamError;
            }
        } finally {
            archive.stream.unpipe(parser);
            const noopError = () => undefined;
            archive.stream.on('error', noopError);
            parser.on('error', noopError);
            archive.stream.removeListener('error', onArchiveError);
            parser.removeListener('error', onParserError);
            if (!archive.stream.destroyed) {
                archive.stream.destroy();
            }
            if (!parser.destroyed) {
                parser.destroy();
            }
        }

        if (validImages === 0) {
            throw new TomographyImportFatalError('NO_VALID_DICOM', 'Nenhum arquivo DICOM de imagem válido foi encontrado no arquivo enviado.');
        }

        const parsedStudies = toParsedStudies(studyBuckets, importRecord.title);
        const uploaderName = (await resolveActorDisplayName(deps.usersRepository, importRecord.requestedById)) ?? DEFAULT_ACTOR_NAME;
        const persisted = await deps.repository.persistImportedStudies(patient.id, importRecord.requestedById, uploaderName, parsedStudies);

        const artifacts = await deps.repository.listImportArtifacts(importRecord.id);
        for (const artifact of artifacts) {
            if (!persisted.referencedStorageKeys.has(artifact.storageKey)) {
                await deleteObjectBestEffort(deps.storageProvider, artifact.storageDriver, artifact.storageKey);
            }
        }
        for (const artifact of storedArtifacts) {
            if (!persisted.referencedStorageKeys.has(artifact.storageKey)) {
                await deleteObjectBestEffort(deps.storageProvider, artifact.storageDriver, artifact.storageKey);
            }
        }
        await deps.repository.deleteImportArtifacts(importRecord.id);
        await deleteObjectBestEffort(deps.storageProvider, importRecord.archiveStorageDriver, importRecord.archiveStorageKey);

        const resultSummary = {
            studiesCount: persisted.studyIds.length,
            seriesCount: persisted.seriesCount,
            instanceCount: persisted.instanceCount,
            skippedDuplicateInstances: persisted.skippedDuplicateInstances,
            skippedEntries,
            invalidDicomFiles,
        };

        const completed = await deps.repository.markImportCompleted(importRecord.id, resultSummary);
        const completedAt = completed?.completedAt ?? new Date();

        try {
            for (let index = 0; index < parsedStudies.length; index += 1) {
                const study = parsedStudies[index];
                const studyId = persisted.studyIds[index];
                if (!studyId) continue;
                const seriesCount = study.series.length;
                const instanceCount = study.series.reduce((total, series) => total + series.instances.length, 0);
                await timelineRecorder.record({
                    patientId: patient.id,
                    actorId: importRecord.requestedById,
                    actorName: uploaderName,
                    category: 'clinical',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_TOMOGRAPHY_IMPORTED,
                    title: 'Tomografia importada',
                    summary: `${study.title} — ${seriesCount} ${seriesCount === 1 ? 'série' : 'séries'}, ${instanceCount} ${instanceCount === 1 ? 'corte' : 'cortes'}.`,
                    entityType: 'patient_tomography',
                    entityId: studyId,
                    metadata: {
                        title: study.title,
                        modality: study.modality,
                        studyDate: study.studyDate,
                        seriesCount,
                        instanceCount,
                        hasPatientDataMismatch: study.hasPatientDataMismatch,
                    },
                    occurredAt: completedAt,
                });
            }
            await activityTracker.touchActivity({
                patientId: patient.id,
                activityType: 'tomography',
                occurredAt: completedAt,
                professionalId: importRecord.requestedById,
            });
            await auditLogger.recordBestEffort({
                actorId: importRecord.requestedById,
                action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_IMPORTED,
                entityType: 'patient_tomography_import',
                entityId: importRecord.id,
                subjectId: patient.id,
                metadata: resultSummary,
            });
        } catch (error) {
            logger.error({ err: error, importId: importRecord.id }, '[TomographyImport] Falha ao registrar timeline/auditoria após importação concluída.');
        }

        return completed;
    } catch (error) {
        const fatal = error instanceof TomographyImportFatalError ? error : null;
        const errorCode = fatal?.code ?? 'IMPORT_PROCESSING_FAILED';
        const errorMessage = fatal?.message ?? 'Não foi possível processar o arquivo de tomografia.';
        logger.error({ err: error, importId: importRecord.id, errorCode }, '[TomographyImport] Falha ao processar importação de tomografia.');

        await cleanupArtifacts(deps, importRecord, storedArtifacts);
        const failed = await deps.repository.markImportFailed(importRecord.id, errorCode, errorMessage);
        await auditLogger.recordBestEffort({
            actorId: importRecord.requestedById,
            action: AUDIT_ACTIONS.PATIENT_TOMOGRAPHY_IMPORT_FAILED,
            status: 'failure',
            entityType: 'patient_tomography_import',
            entityId: importRecord.id,
            subjectId: importRecord.patientId,
            metadata: { errorCode },
        });
        return failed;
    }
}

async function cleanupExpiredImports(deps: PatientTomographyImportWorkerDeps): Promise<void> {
    const now = new Date();
    const expired =
        typeof deps.repository.claimExpiredPendingImports === 'function'
            ? await deps.repository.claimExpiredPendingImports(now, EXPIRED_CLEANUP_BATCH_SIZE)
            : await deps.repository.listExpiredPendingImports(now, EXPIRED_CLEANUP_BATCH_SIZE);
    for (const item of expired) {
        await cleanupArtifacts(deps, item, []);
        if (typeof deps.repository.claimExpiredPendingImports !== 'function') {
            await deps.repository.markImportCancelled(item.id, 'IMPORT_EXPIRED', 'O prazo para envio da importação expirou.');
        }
    }
    const stale = await deps.repository.recoverStaleProcessing(new Date(now.getTime() - STALE_PROCESSING_TIMEOUT_MS));
    for (const item of stale) {
        await cleanupArtifacts(deps, item, []);
    }
}

export function startPatientTomographyImportWorker(deps: PatientTomographyImportWorkerDeps): PatientTomographyImportWorkerHandle {
    if (!Number.isFinite(deps.config.pollIntervalMs) || deps.config.pollIntervalMs < 500) {
        throw new Error('Configuração do worker de tomografias inválida: pollIntervalMs deve ser no mínimo 500 ms.');
    }

    let stopped = false;
    let currentRun: Promise<void> | null = null;

    const runOnce = async (): Promise<void> => {
        if (stopped) return;
        if (currentRun) {
            await currentRun;
            return;
        }

        const execution = (async () => {
            try {
                await cleanupExpiredImports(deps);
                while (!stopped) {
                    const job = await deps.repository.claimNextQueuedImport();
                    if (!job) break;
                    await processPatientTomographyImport(deps, job);
                }
            } catch (error) {
                logger.error({ err: error }, '[TomographyImport] Erro inesperado no worker de importação de tomografias.');
            }
        })();

        currentRun = execution;
        try {
            await execution;
        } finally {
            currentRun = null;
        }
    };

    const interval = setInterval(() => {
        void runOnce();
    }, deps.config.pollIntervalMs);
    interval.unref();
    void runOnce();

    return {
        stop() {
            stopped = true;
            clearInterval(interval);
        },
        async waitForCurrentRun() {
            if (currentRun) {
                await currentRun;
            }
        },
        runOnce,
    };
}
