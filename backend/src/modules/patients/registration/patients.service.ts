import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { maskCpfForList } from '@/common/utils/cpf';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { PatientAccessPolicy, PatientAccessSummary } from '../shared/patient-access-policy';
import { IPatientViewDedupeCache, PATIENT_VIEW_DEDUPE_TTL_SECONDS, shouldAuditPatientView } from '../shared/view-dedupe';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import {
    assertPatientDomainInvariants,
    buildPatientCreatePersistenceInput,
    buildUpdatedFieldsSummary,
    normalizePatientUpdatePayload,
} from './patient-domain';
import { IPatientsRepository } from './patients.repository';
import { CreatePatientDTO, UpdatePatientDTO } from './patients.schemas';
import { PaginatedPatientsResponse, Patient, PatientListAccessScope, PatientsFilters } from './patients.types';

export type { IPatientViewDedupeCache };

export class PatientsService {
    constructor(
        private readonly patientsRepository: IPatientsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
    ) {}

    async getAccessSummary(actorId: string): Promise<PatientAccessSummary> {
        if (!this.patientAccessPolicy) {
            return {
                canAccess: true,
                visibilityScope: 'all',
                hasActiveGrants: false,
                hasLinkedPatients: true,
            };
        }
        return this.patientAccessPolicy.getAccessSummary(actorId);
    }

    async list(page: number, limit: number, filters?: PatientsFilters, actorId?: string): Promise<PaginatedPatientsResponse> {
        let accessScope: PatientListAccessScope | undefined;
        if (this.patientAccessPolicy && actorId) {
            accessScope = await this.patientAccessPolicy.resolveListScope(actorId);
        }

        const { patients, total } = await this.patientsRepository.findMany(page, limit, filters, accessScope);
        const totalPages = Math.ceil(total / limit) || 1;

        return {
            // Minimização LGPD: mascara o CPF na listagem; CPF integral só trafega no detalhe auditado (`show`)
            patients: patients.map((patient) => ({
                ...patient,
                cpf: maskCpfForList(patient.cpf),
            })),
            meta: {
                page,
                limit,
                total,
                totalPages,
                ...(accessScope ? { visibilityScope: accessScope.scope } : {}),
            },
        };
    }

    async show(id: string, actorId: string): Promise<Patient> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_show');

        const patient = await this.patientsRepository.findById(id);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }

        const shouldRecordAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:patient-viewed:${actorId}:${patient.id}`, PATIENT_VIEW_DEDUPE_TTL_SECONDS);

        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.PATIENT_VIEWED,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });
        }

        return patient;
    }

    async create(data: CreatePatientDTO, actorId: string): Promise<Patient> {
        assertActorId(actorId);

        const persistencePayload = buildPatientCreatePersistenceInput(data, actorId);

        assertPatientDomainInvariants({
            birthDate: persistencePayload.birthDate,
            isIncapable: persistencePayload.isIncapable ?? false,
            coverageType: persistencePayload.coverageType ?? 'particular',
            insuranceName: persistencePayload.insuranceName ?? null,
            insuranceCardNumber: persistencePayload.insuranceCardNumber ?? null,
            legalGuardianName: persistencePayload.legalGuardianName ?? null,
            legalGuardianRelationship: persistencePayload.legalGuardianRelationship ?? null,
            legalGuardianPhone: persistencePayload.legalGuardianPhone ?? null,
        });

        return this.patientsRepository.transaction(async (tx) => {
            const created = await this.patientsRepository.create(persistencePayload, tx);

            const coverageDescription =
                created.coverageType === 'convenio' ? `atendimento por convênio${created.insuranceName ? ` (${created.insuranceName})` : ''}` : 'atendimento particular';
            const guardianSuffix = created.legalGuardianName ? ' · com responsável legal' : '';

            await this.timelineRecorder.record(
                {
                    patientId: created.id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                    title: 'Cadastro do paciente realizado',
                    summary: `Ficha aberta com ${coverageDescription}${guardianSuffix}.`,
                    entityType: 'patient',
                    entityId: created.id,
                    metadata: {
                        coverageType: created.coverageType,
                        hasLegalGuardian: Boolean(created.legalGuardianName),
                        hasSpouse: Boolean(created.spouseName),
                    },
                    occurredAt: created.createdAt,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_CREATED,
                    entityType: 'patient',
                    entityId: created.id,
                    subjectId: created.id,
                    metadata: {
                        coverageType: created.coverageType,
                        hasLegalGuardian: Boolean(created.legalGuardianName),
                        hasSpouse: Boolean(created.spouseName),
                    },
                },
                tx,
            );

            return created;
        });
    }

    async update(id: string, data: UpdatePatientDTO, actorId: string): Promise<Patient> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_update');

        const { expectedUpdatedAt, ...rawFields } = data;
        const definedEntries = Object.entries(rawFields).filter(([, value]) => value !== undefined);
        if (definedEntries.length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }

        return this.patientsRepository.transaction(async (tx) => {
            // Bloqueio pessimista de linha (FOR UPDATE) fecha TOCTOU em edições parciais simultâneas
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            if (expectedUpdatedAt && existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
                throw new AppError('Este cadastro foi alterado por outro usuário enquanto você editava. Recarregue os dados e tente novamente.', 409);
            }

            const updatePayload = normalizePatientUpdatePayload(definedEntries, existing);
            const effectiveCoverageType = updatePayload.coverageType ?? existing.coverageType;

            assertPatientDomainInvariants({
                birthDate: updatePayload.birthDate ?? existing.birthDate,
                isIncapable: updatePayload.isIncapable ?? existing.isIncapable,
                coverageType: effectiveCoverageType,
                insuranceName: updatePayload.insuranceName !== undefined ? updatePayload.insuranceName : existing.insuranceName,
                insuranceCardNumber: updatePayload.insuranceCardNumber !== undefined ? updatePayload.insuranceCardNumber : existing.insuranceCardNumber,
                legalGuardianName: updatePayload.legalGuardianName !== undefined ? updatePayload.legalGuardianName : existing.legalGuardianName,
                legalGuardianRelationship:
                    updatePayload.legalGuardianRelationship !== undefined ? updatePayload.legalGuardianRelationship : existing.legalGuardianRelationship,
                legalGuardianPhone: updatePayload.legalGuardianPhone !== undefined ? updatePayload.legalGuardianPhone : existing.legalGuardianPhone,
            });

            const changedFields = Object.entries(updatePayload)
                .filter(([key, value]) => value !== undefined && existing[key as keyof Patient] !== value)
                .map(([key]) => key);

            if (changedFields.length === 0) {
                return existing;
            }

            updatePayload.updatedById = actorId;

            const updated = await this.patientsRepository.update(id, updatePayload, tx);
            if (!updated) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            await this.timelineRecorder.record(
                {
                    patientId: id,
                    actorId,
                    category: 'registration',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_UPDATED,
                    title: 'Dados cadastrais atualizados',
                    summary: buildUpdatedFieldsSummary(changedFields),
                    entityType: 'patient',
                    entityId: id,
                    metadata: { changedFields },
                    occurredAt: updated.updatedAt,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_UPDATED,
                    entityType: 'patient',
                    entityId: id,
                    subjectId: id,
                    metadata: { changedFields },
                },
                tx,
            );

            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        await this.patientAccessPolicy?.assertCanAccessPatient(actorId, id, 'patient_delete');

        await this.patientsRepository.transaction(async (tx) => {
            const existing = await this.patientsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            const hasClinicalRecords = await this.patientsRepository.hasClinicalRecords(id, tx);
            if (hasClinicalRecords) {
                throw new AppError('Não é possível excluir este paciente pois existem registros clínicos vinculados ao prontuário.', 409);
            }

            const deleted = await this.patientsRepository.delete(id, tx);
            if (!deleted) {
                throw new AppError('Paciente não encontrado.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_DELETED,
                    entityType: 'patient',
                    entityId: id,
                    subjectId: id,
                },
                tx,
            );
        });
    }
}
