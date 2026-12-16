import { AppError } from '@/common/exceptions/AppError';
import { maskCpfForList } from '@/common/utils/cpf';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from './patient-timeline.service';
import { IPatientsRepository } from './repositories/patients.repository';
import { CreatePatientDTO, isMinorFromIsoDate, UpdatePatientDTO } from './schemas/patients.schemas';
import { PATIENT_TIMELINE_ACTIONS } from './types/patient-timeline.types';
import { CreatePatientPersistenceInput, PaginatedPatientsResponse, Patient, PatientsFilters, UpdatePatientPersistenceInput } from './types/patients.types';

export interface IPatientViewDedupeCache {
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
}

const PATIENT_VIEW_DEDUPE_TTL_SECONDS = 30;

const PATIENT_FIELD_LABELS: Record<string, string> = {
    fullName: 'Nome completo',
    socialName: 'Nome social',
    cpf: 'CPF',
    birthDate: 'Data de nascimento',
    biologicalSex: 'Sexo biológico',
    genderIdentity: 'Identidade de gênero',
    genderIdentityOther: 'Especificação de gênero',
    maritalStatus: 'Estado civil',
    isIncapable: 'Incapacidade civil/cognitiva',
    phone: 'Telefone principal',
    email: 'E-mail',
    emergencyContactName: 'Contato de emergência',
    emergencyContactPhone: 'Telefone de emergência',
    zipCode: 'CEP',
    street: 'Logradouro',
    streetNumber: 'Número',
    neighborhood: 'Bairro',
    city: 'Cidade',
    state: 'Estado (UF)',
    coverageType: 'Tipo de atendimento',
    insuranceName: 'Convênio',
    insuranceCardNumber: 'Carteirinha do convênio',
    insurancePlan: 'Plano do convênio',
    occupation: 'Ocupação',
    workplace: 'Local de trabalho',
    administrativeNotes: 'Observações administrativas',
    spouseName: 'Nome do cônjuge',
    spouseCpf: 'CPF do cônjuge',
    spouseBirthDate: 'Nascimento do cônjuge',
    spousePhone: 'Telefone do cônjuge',
    legalGuardianName: 'Responsável legal',
    legalGuardianRelationship: 'Vínculo do responsável',
    legalGuardianCpf: 'CPF do responsável',
    legalGuardianBirthDate: 'Nascimento do responsável',
    legalGuardianPhone: 'Telefone do responsável',
};

function buildUpdatedFieldsSummary(changedFields: readonly string[]): string {
    const labels = changedFields.map((field) => PATIENT_FIELD_LABELS[field] ?? field);
    if (labels.length <= 4) {
        return `Campos atualizados: ${labels.join(', ')}.`;
    }

    const remaining = labels.length - 4;
    return `Campos atualizados: ${labels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'campo' : 'campos'}.`;
}

interface PatientDomainInvariantState {
    birthDate: string;
    isIncapable: boolean;
    coverageType: 'particular' | 'convenio';
    insuranceName: string | null;
    insuranceCardNumber: string | null;
    legalGuardianName: string | null;
    legalGuardianRelationship: string | null;
    legalGuardianPhone: string | null;
}

export class PatientsService {
    constructor(
        private readonly patientsRepository: IPatientsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    /**
     * Revalida invariantes de domínio sobre o estado efetivo sob row lock (`FOR UPDATE`),
     * impedindo que edições parciais concorrentes deixem o registro em estado inválido.
     */
    private assertDomainInvariants(state: PatientDomainInvariantState): void {
        if (state.coverageType === 'convenio') {
            if (!state.insuranceName || state.insuranceName.trim().length < 2) {
                throw new AppError('O nome do convênio é obrigatório para atendimentos por convênio.', 400);
            }

            if (!state.insuranceCardNumber || state.insuranceCardNumber.trim().length < 2) {
                throw new AppError('O número da carteirinha ou do Cartão SUS é obrigatório para atendimentos por convênio.', 400);
            }
        }

        const requiresGuardian = isMinorFromIsoDate(state.birthDate) || state.isIncapable;
        if (requiresGuardian) {
            if (!state.legalGuardianName || state.legalGuardianName.trim().length < 3) {
                throw new AppError('O nome completo do responsável legal é obrigatório para menores de 18 anos ou pacientes incapazes.', 400);
            }

            if (!state.legalGuardianRelationship || state.legalGuardianRelationship.trim().length < 2) {
                throw new AppError('O vínculo/parentesco do responsável legal é obrigatório.', 400);
            }

            if (!state.legalGuardianPhone || state.legalGuardianPhone.length < 8) {
                throw new AppError('O telefone do responsável legal é obrigatório.', 400);
            }
        }
    }

    async list(page: number, limit: number, filters?: PatientsFilters): Promise<PaginatedPatientsResponse> {
        const { patients, total } = await this.patientsRepository.findMany(page, limit, filters);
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
            },
        };
    }

    async show(id: string, actorId: string): Promise<Patient> {
        this.assertActorId(actorId);

        const patient = await this.patientsRepository.findById(id);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }

        let shouldRecordAudit = true;
        if (this.viewDedupeCache) {
            const dedupeKey = `audit:patient-viewed:${actorId}:${patient.id}`;
            try {
                const acquired = await this.viewDedupeCache.set(dedupeKey, '1', 'EX', PATIENT_VIEW_DEDUPE_TTL_SECONDS, 'NX');
                shouldRecordAudit = acquired === 'OK';
            } catch {
                // Fail-open: se o Redis estiver indisponível, grava normalmente na auditoria LGPD
                shouldRecordAudit = true;
            }
        }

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
        this.assertActorId(actorId);

        const isParticular = data.coverageType === 'particular';
        const genderIdentity = data.genderIdentity ?? null;

        const persistencePayload: CreatePatientPersistenceInput = {
            fullName: data.fullName,
            socialName: data.socialName ?? null,
            cpf: data.cpf,
            birthDate: data.birthDate,
            biologicalSex: data.biologicalSex,
            genderIdentity,
            genderIdentityOther: genderIdentity === 'other' ? (data.genderIdentityOther ?? null) : null,
            maritalStatus: data.maritalStatus ?? null,
            isIncapable: data.isIncapable,
            phone: data.phone,
            email: data.email ?? null,
            emergencyContactName: data.emergencyContactName ?? null,
            emergencyContactPhone: data.emergencyContactPhone ?? null,
            zipCode: data.zipCode ?? null,
            street: data.street ?? null,
            streetNumber: data.streetNumber ?? null,
            neighborhood: data.neighborhood ?? null,
            city: data.city ?? null,
            state: data.state ?? null,
            coverageType: data.coverageType,
            insuranceName: isParticular ? null : (data.insuranceName ?? null),
            insuranceCardNumber: isParticular ? null : (data.insuranceCardNumber ?? null),
            insurancePlan: isParticular ? null : (data.insurancePlan ?? null),
            occupation: data.occupation ?? null,
            workplace: data.workplace ?? null,
            administrativeNotes: data.administrativeNotes ?? null,
            spouseName: data.spouseName ?? null,
            spouseCpf: data.spouseCpf ?? null,
            spouseBirthDate: data.spouseBirthDate ?? null,
            spousePhone: data.spousePhone ?? null,
            legalGuardianName: data.legalGuardianName ?? null,
            legalGuardianRelationship: data.legalGuardianRelationship ?? null,
            legalGuardianCpf: data.legalGuardianCpf ?? null,
            legalGuardianBirthDate: data.legalGuardianBirthDate ?? null,
            legalGuardianPhone: data.legalGuardianPhone ?? null,
            createdById: actorId,
            updatedById: null,
        };

        this.assertDomainInvariants({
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
        this.assertActorId(actorId);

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

            const updatePayload: UpdatePatientPersistenceInput = Object.fromEntries(definedEntries);

            const effectiveCoverageType = updatePayload.coverageType ?? existing.coverageType;
            if (effectiveCoverageType === 'particular') {
                if (existing.insuranceName !== null || updatePayload.insuranceName !== undefined) {
                    updatePayload.insuranceName = null;
                }
                if (existing.insuranceCardNumber !== null || updatePayload.insuranceCardNumber !== undefined) {
                    updatePayload.insuranceCardNumber = null;
                }
                if (existing.insurancePlan !== null || updatePayload.insurancePlan !== undefined) {
                    updatePayload.insurancePlan = null;
                }
            }

            const effectiveGenderIdentity = updatePayload.genderIdentity !== undefined ? updatePayload.genderIdentity : existing.genderIdentity;
            if (effectiveGenderIdentity !== 'other' && (existing.genderIdentityOther !== null || updatePayload.genderIdentityOther !== undefined)) {
                updatePayload.genderIdentityOther = null;
            }

            this.assertDomainInvariants({
                birthDate: updatePayload.birthDate ?? existing.birthDate,
                isIncapable: updatePayload.isIncapable ?? existing.isIncapable,
                coverageType: effectiveCoverageType,
                insuranceName: updatePayload.insuranceName !== undefined ? updatePayload.insuranceName : existing.insuranceName,
                insuranceCardNumber: updatePayload.insuranceCardNumber !== undefined ? updatePayload.insuranceCardNumber : existing.insuranceCardNumber,
                legalGuardianName: updatePayload.legalGuardianName !== undefined ? updatePayload.legalGuardianName : existing.legalGuardianName,
                legalGuardianRelationship: updatePayload.legalGuardianRelationship !== undefined ? updatePayload.legalGuardianRelationship : existing.legalGuardianRelationship,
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
        this.assertActorId(actorId);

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
