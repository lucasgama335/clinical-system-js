import { formatProfessionalCouncilLabel } from '@/common/constants/health-councils';
import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { DocumentSignatureDeleteGuard, DocumentSignatureSummaryProvider } from '@/modules/document-signatures/document-signatures.types';
import { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { resolveActorDisplayName } from '../shared/actor-display-name';
import { PatientAccessPolicy } from '../shared/patient-access-policy';
import { IPatientActivityTracker, noopPatientActivityTracker } from '../shared/patient-activity-tracker';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { IPatientDocumentsRepository } from './patient-documents.repository';
import { CreatePatientDocumentDTO, UpdatePatientDocumentDTO } from './patient-documents.schemas';
import {
    PatientDocumentItem,
    PatientDocumentPayloadJson,
    PatientDocumentRecord,
    PatientDocumentsListFilters,
    PatientDocumentsListResponse,
    PatientDocumentType,
} from './patient-documents.types';

const DEFAULT_ACTOR_NAME = 'Profissional da equipe';

const DOCUMENT_TYPE_LABELS: Record<PatientDocumentType, string> = {
    medical_certificate: 'Atestado Médico',
    prescription: 'Receituário',
    attendance_declaration: 'Declaração de Comparecimento',
    companion_declaration: 'Declaração de Acompanhamento',
};

function buildDefaultTitle(dto: CreatePatientDocumentDTO): string {
    switch (dto.type) {
        case 'medical_certificate': {
            if (dto.daysOff) {
                return `Atestado Médico — ${dto.daysOff} ${dto.daysOff === 1 ? 'dia' : 'dias'}`;
            }
            return 'Atestado Médico';
        }
        case 'prescription': {
            const kindLabel = dto.prescriptionKind === 'special_control' ? 'Receituário de Controle Especial' : 'Receituário Simples';
            const count = dto.items.length;
            return `${kindLabel} (${count} ${count === 1 ? 'item' : 'itens'})`;
        }
        case 'attendance_declaration':
            return 'Declaração de Comparecimento';
        case 'companion_declaration':
            return `Declaração de Acompanhamento — ${dto.companionName}`;
    }
}

function extractPayloadFromDto(dto: CreatePatientDocumentDTO): PatientDocumentPayloadJson {
    switch (dto.type) {
        case 'medical_certificate':
            return {
                purpose: dto.purpose,
                daysOff: dto.daysOff,
                startDate: dto.startDate,
                cidCode: dto.cidCode,
                includeCid: dto.includeCid,
                observations: dto.observations,
            };
        case 'prescription':
            return {
                prescriptionKind: dto.prescriptionKind,
                items: dto.items.map((item) => ({
                    medication: item.medication,
                    dosage: item.dosage,
                    route: item.route,
                    frequency: item.frequency,
                    duration: item.duration,
                    quantity: item.quantity,
                    instructions: item.instructions,
                })),
                generalInstructions: dto.generalInstructions,
            };
        case 'attendance_declaration':
            return {
                attendanceDate: dto.attendanceDate,
                arrivalTime: dto.arrivalTime,
                departureTime: dto.departureTime,
                reason: dto.reason,
                observations: dto.observations,
            };
        case 'companion_declaration':
            return {
                companionName: dto.companionName,
                companionCpf: dto.companionCpf,
                companionRelationship: dto.companionRelationship,
                attendanceDate: dto.attendanceDate,
                arrivalTime: dto.arrivalTime,
                departureTime: dto.departureTime,
                observations: dto.observations,
            };
    }
}

function buildTimelineSummary(type: PatientDocumentType, title: string, payload: PatientDocumentPayloadJson): string {
    const typeLabel = DOCUMENT_TYPE_LABELS[type];
    if (type === 'medical_certificate' && 'daysOff' in payload) {
        const daysLabel = payload.daysOff ? `${payload.daysOff} ${payload.daysOff === 1 ? 'dia' : 'dias'}` : 'sem afastamento especificado';
        return `${title} (${daysLabel}).`;
    }
    if (type === 'prescription' && 'items' in payload) {
        const count = payload.items.length;
        return `${title} — ${count} ${count === 1 ? 'medicamento prescrito' : 'medicamentos prescritos'}.`;
    }
    if (type === 'attendance_declaration' && 'arrivalTime' in payload && !('companionName' in payload)) {
        return `${typeLabel} das ${payload.arrivalTime} às ${payload.departureTime}.`;
    }
    if (type === 'companion_declaration' && 'companionName' in payload) {
        return `${typeLabel} para ${payload.companionName} (${payload.arrivalTime}–${payload.departureTime}).`;
    }
    return title;
}

function mapRecordToItem(record: PatientDocumentRecord, departmentName: string | null): PatientDocumentItem {
    return {
        id: record.id,
        patientId: record.patientId,
        type: record.type,
        title: record.title,
        issuedAt: record.issuedAt,
        professional: {
            id: record.professionalId,
            name: record.professionalName,
            council: record.professionalCouncil,
        },
        department:
            record.departmentId || departmentName
                ? {
                      id: record.departmentId,
                      name: departmentName,
                  }
                : null,
        payload: record.payload,
        updatedBy:
            record.updatedById || record.updatedByName
                ? {
                      id: record.updatedById,
                      name: record.updatedByName ?? DEFAULT_ACTOR_NAME,
                  }
                : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        signature: null,
    };
}

export class PatientDocumentsService {
    constructor(
        private readonly documentsRepository: IPatientDocumentsRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
        private readonly signatureSummaryProvider?: DocumentSignatureSummaryProvider,
        private readonly signatureDeleteGuard?: DocumentSignatureDeleteGuard,
    ) {}

    private async assertMedicalRecordPermissions(actorId: string, patientId: string, requiredPermissions: readonly string[]): Promise<readonly string[]> {
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return actorPermissions;
        }
        const missing = requiredPermissions.filter((perm) => !actorPermissions.includes(perm));
        if (missing.length > 0) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'patient_document',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    reason: 'missing_medical_records_permission',
                    missingPermissions: missing,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar ou emitir documentos clínicos.', 403);
        }
        return actorPermissions;
    }

    private async assertPatientExists(patientId: string): Promise<void> {
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
    }

    private async resolveDepartment(departmentId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) {
            return { id: null, name: null };
        }
        const department = await this.departmentsRepository.findById(departmentId);
        if (!department) {
            throw new AppError('Departamento ou especialidade informado não encontrado.', 400);
        }
        return { id: department.id, name: department.name };
    }

    private async assertCanMutateDocument(actorId: string, actorPermissions: readonly string[], existing: PatientDocumentRecord, operation: 'update' | 'delete'): Promise<void> {
        if (actorPermissions.includes(PERMISSIONS.ALL) || existing.professionalId === actorId) {
            return;
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'patient_document',
            entityId: existing.id,
            subjectId: existing.patientId,
            metadata: {
                reason: 'patient_document_author_only',
                attemptedOperation: operation,
                ownerId: existing.professionalId,
            },
        });
        throw new AppError('Acesso negado. Apenas o profissional emissor ou um administrador pode alterar ou excluir este documento.', 403);
    }

    async list(patientId: string, actorId: string, filters: PatientDocumentsListFilters): Promise<PatientDocumentsListResponse> {
        assertActorId(actorId);
        await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_documents_list');
        await this.assertPatientExists(patientId);
        const page = Math.max(1, filters.page ?? 1);
        const [documents, countsByType, filteredTotal] = await Promise.all([
            this.documentsRepository.findMany(patientId, { ...filters, page }),
            this.documentsRepository.countByType(patientId),
            this.documentsRepository.count ? this.documentsRepository.count(patientId, { type: filters.type, search: filters.search }) : Promise.resolve(null),
        ]);
        const signatures = await this.signatureSummaryProvider?.getLatestSummaries(
            patientId,
            'patient_document',
            documents.map((document) => document.id),
        );
        const enrichedDocuments = documents.map((document) => ({
            ...document,
            signature: signatures?.get(document.id) ?? document.signature ?? null,
        }));
        const total = filteredTotal ?? (filters.type && !filters.search ? countsByType[filters.type] : enrichedDocuments.length);
        const totalPages = Math.max(1, Math.ceil(total / filters.limit));
        const dedupeKey = `audit:patient-documents-listed:${actorId}:${patientId}:${filters.type ?? 'all'}`;
        const shouldAudit = await shouldAuditPatientView(this.viewDedupeCache, dedupeKey, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_DOCUMENTS_LISTED,
                entityType: 'patient_document',
                entityId: patientId,
                subjectId: patientId,
                metadata: {
                    type: filters.type ?? null,
                    returnedCount: documents.length,
                },
            });
        }
        return {
            documents: enrichedDocuments,
            meta: {
                total,
                page,
                limit: filters.limit,
                totalPages,
                countsByType,
            },
        };
    }

    async show(patientId: string, documentId: string, actorId: string): Promise<PatientDocumentItem> {
        assertActorId(actorId);
        await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_document_show');
        await this.assertPatientExists(patientId);
        const document = await this.documentsRepository.findById(patientId, documentId);
        if (!document) {
            throw new AppError('Documento não encontrado.', 404);
        }
        const signature = await this.signatureSummaryProvider?.getLatestSummary(patientId, 'patient_document', document.id);
        const enrichedDocument = { ...document, signature: signature ?? document.signature ?? null };
        const shouldAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:patient-document-viewed:${actorId}:${document.id}`, PATIENT_VIEW_DEDUPE_TTL_SECONDS);
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_DOCUMENT_VIEWED,
                entityType: 'patient_document',
                entityId: document.id,
                subjectId: patientId,
                metadata: { type: document.type },
            });
        }
        return enrichedDocument;
    }

    async printOne(patientId: string, documentId: string, actorId: string): Promise<PatientDocumentItem> {
        assertActorId(actorId);
        await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_document_print');
        await this.assertPatientExists(patientId);
        const document = await this.documentsRepository.findById(patientId, documentId);
        if (!document) {
            throw new AppError('Documento não encontrado.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.PATIENT_DOCUMENT_PRINTED,
            entityType: 'patient_document',
            entityId: document.id,
            subjectId: patientId,
            metadata: {
                type: document.type,
                title: document.title,
            },
        });
        return document;
    }

    async create(patientId: string, data: CreatePatientDocumentDTO, actorId: string): Promise<PatientDocumentItem> {
        assertActorId(actorId);
        await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_document_create');
        await this.assertPatientExists(patientId);
        const department = await this.resolveDepartment(data.departmentId);
        const actorUser = this.usersRepository ? await this.usersRepository.findById(actorId) : null;
        const explicitActorName = actorUser ? `${actorUser.firstName} ${actorUser.lastName}`.trim() : undefined;
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId, { explicitActorName })) ?? DEFAULT_ACTOR_NAME;
        const userCouncil = formatProfessionalCouncilLabel(actorUser ?? {});
        const title = data.title ?? buildDefaultTitle(data);
        const issuedAt = data.issuedAt ?? new Date();
        const payload = extractPayloadFromDto(data);
        return this.documentsRepository.transaction(async (tx: TransactionClient) => {
            const created = await this.documentsRepository.create(
                {
                    patientId,
                    type: data.type,
                    title,
                    issuedAt,
                    professionalId: actorId,
                    professionalName: actorName,
                    professionalCouncil: data.professionalCouncil ?? userCouncil,
                    departmentId: department.id,
                    departmentName: department.name,
                    payload,
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    actorName,
                    category: 'document',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_DOCUMENT_CREATED,
                    title: `${DOCUMENT_TYPE_LABELS[created.type]} emitido`,
                    summary: buildTimelineSummary(created.type, created.title, created.payload),
                    entityType: 'patient_document',
                    entityId: created.id,
                    metadata: {
                        type: created.type,
                        title: created.title,
                    },
                    occurredAt: created.issuedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_DOCUMENT_CREATED,
                    entityType: 'patient_document',
                    entityId: created.id,
                    subjectId: patientId,
                    metadata: {
                        type: created.type,
                        title: created.title,
                        departmentId: created.departmentId,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.touchActivity(
                {
                    patientId,
                    activityType: 'document',
                    occurredAt: created.issuedAt,
                    departmentId: created.departmentId,
                    professionalId: created.professionalId,
                },
                tx,
            );
            return mapRecordToItem(created, department.name);
        });
    }

    async update(patientId: string, documentId: string, data: UpdatePatientDocumentDTO, actorId: string): Promise<PatientDocumentItem> {
        assertActorId(actorId);
        const actorPermissions = await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_document_update');
        await this.assertPatientExists(patientId);
        const department = await this.resolveDepartment(data.departmentId);
        const actorUser = this.usersRepository ? await this.usersRepository.findById(actorId) : null;
        const explicitActorName = actorUser ? `${actorUser.firstName} ${actorUser.lastName}`.trim() : undefined;
        const actorName = (await resolveActorDisplayName(this.usersRepository, actorId, { explicitActorName })) ?? DEFAULT_ACTOR_NAME;
        const userCouncil = formatProfessionalCouncilLabel(actorUser ?? {});
        return this.documentsRepository.transaction(async (tx: TransactionClient) => {
            const existing = await this.documentsRepository.findRecordByIdForUpdate(patientId, documentId, tx);
            if (!existing) {
                throw new AppError('Documento não encontrado.', 404);
            }
            await this.assertCanMutateDocument(actorId, actorPermissions, existing, 'update');
            if (data.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(data.expectedUpdatedAt).getTime()) {
                throw new AppError('Este registro foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'STALE_VERSION');
            }
            await this.signatureDeleteGuard?.assertCanUpdateTarget?.(patientId, 'patient_document', existing.id, tx);
            if (data.type !== existing.type) {
                throw new AppError('Não é permitido alterar o tipo de um documento já emitido.', 400);
            }
            const title = data.title ?? buildDefaultTitle(data);
            const issuedAt = data.issuedAt ?? existing.issuedAt;
            const payload = extractPayloadFromDto(data);
            const resolvedCouncil =
                data.professionalCouncil ?? (existing.professionalId === actorId ? (userCouncil ?? existing.professionalCouncil) : existing.professionalCouncil);
            const updated = await this.documentsRepository.update(
                existing.id,
                patientId,
                {
                    title,
                    issuedAt,
                    professionalCouncil: resolvedCouncil,
                    departmentId: department.id,
                    departmentName: department.name,
                    payload,
                    updatedById: actorId,
                    updatedByName: actorName,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Documento não encontrado.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    actorName,
                    category: 'document',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_DOCUMENT_UPDATED,
                    title: `${DOCUMENT_TYPE_LABELS[updated.type]} atualizado`,
                    summary: buildTimelineSummary(updated.type, updated.title, updated.payload),
                    entityType: 'patient_document',
                    entityId: updated.id,
                    metadata: {
                        type: updated.type,
                        title: updated.title,
                    },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_DOCUMENT_UPDATED,
                    entityType: 'patient_document',
                    entityId: updated.id,
                    subjectId: patientId,
                    metadata: {
                        type: updated.type,
                        title: updated.title,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patientId, tx);
            return mapRecordToItem(updated, department.name);
        });
    }

    async delete(patientId: string, documentId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.assertMedicalRecordPermissions(actorId, patientId, [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_document_delete');
        await this.assertPatientExists(patientId);
        const actorName = await resolveActorDisplayName(this.usersRepository, actorId);
        const canDeleteSigned =
            actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.MEDICAL_RECORDS_DELETE_SIGNED);
        const { releasedUploads, autentiqueDocumentIdToDelete } = await this.documentsRepository.transaction(async (tx: TransactionClient) => {
            const existing = await this.documentsRepository.findRecordByIdForUpdate(patientId, documentId, tx);
            if (!existing) {
                throw new AppError('Documento não encontrado.', 404);
            }
            await this.assertCanMutateDocument(actorId, actorPermissions, existing, 'delete');
            const deleteCheck = await this.signatureDeleteGuard?.assertCanDeleteTarget(
                patientId,
                'patient_document',
                existing.id,
                {
                    allowSigned: canDeleteSigned,
                    actorId,
                },
                tx,
            );
            const releasedUploadRefs = this.signatureDeleteGuard
                ? await this.signatureDeleteGuard.releaseUploadsForDeletedTarget(patientId, 'patient_document', existing.id, tx)
                : [];
            const deleted = await this.documentsRepository.delete(existing.id, patientId, tx);
            if (!deleted) {
                throw new AppError('Documento não encontrado.', 404);
            }
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    actorName,
                    category: 'document',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_DOCUMENT_DELETED,
                    title: `${DOCUMENT_TYPE_LABELS[existing.type]} excluído`,
                    summary: `${existing.title} foi removido do prontuário.`,
                    entityType: 'patient_document',
                    entityId: existing.id,
                    metadata: {
                        type: existing.type,
                        title: existing.title,
                    },
                    occurredAt: new Date(),
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_DOCUMENT_DELETED,
                    entityType: 'patient_document',
                    entityId: existing.id,
                    subjectId: patientId,
                    metadata: {
                        type: existing.type,
                        title: existing.title,
                    },
                },
                tx,
            );
            await this.patientActivityTracker.recalculate(patientId, tx);
            return {
                releasedUploads: releasedUploadRefs,
                autentiqueDocumentIdToDelete: deleteCheck?.autentiqueDocumentIdToDelete ?? null,
            };
        });
        await this.signatureDeleteGuard?.deleteExternalDocumentBestEffort?.(autentiqueDocumentIdToDelete);
        await this.signatureDeleteGuard?.deleteReleasedUploads(releasedUploads);
    }
}
