import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import type { IFinancialOrdersRepository } from '@/modules/financial/repositories/financial-orders.repository';
import { DENTAL_REGION_LABELS } from '@/modules/patients/budgets/patient-budgets.types';
import type { DentalRegionCode } from '@/modules/patients/budgets/patient-budgets.types';
import { isDentalServiceType, resolveBudgetCapabilities } from '@/modules/patients/budgets/patient-budgets.domain';
import type { IPatientBudgetsRepository } from '@/modules/patients/budgets/patient-budgets.repository';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { DentalFollowupHistoryChange } from '@/database/schema';
import {
    MAX_REGIONS,
    MAX_REGION_LENGTH,
    MAX_TOOTH_CODES,
    isValidFdiToothCode,
    normalizeBrazilianPhoneDigits,
    normalizeHexColor,
    normalizeRegions,
    normalizeToothCodes,
} from './domain/dental-followups.constants';
import type {
    CreateDentalFollowupInput,
    CreateDentalFollowupNoteInput,
    CreateDentalLabelInput,
    CreateDentalLaboratoryInput,
    DentalFollowupDetail,
    DentalFollowupJoinedRow,
    DentalFollowupNoteView,
    DentalFollowupOptions,
    DentalFollowupProfessionalSummary,
    DentalFollowupSummary,
    UnapprovedDentalBudgetsListResult,
    UpdateDentalFollowupInput,
    UpdateDentalFollowupLinksInput,
    UpdateDentalFollowupStageInput,
    UpdateDentalLabelInput,
    UpdateDentalLaboratoryInput,
} from './dental-followups.types';
import type { DentalFollowupUnapprovedBudgetsListQuery } from './dental-followups.schemas';
import type { DentalFollowupBoardFilters } from './dental-followups.types';
import type { DentalLabelRecord, IDentalLabelsRepository } from './repositories/dental-labels.repository';
import type { DentalLaboratoryRecord, IDentalLaboratoriesRepository } from './repositories/dental-laboratories.repository';
import type { DentalFollowupRecord, IDentalFollowupsRepository } from './repositories/dental-followups.repository';

export interface DentalFollowupsServiceDeps {
    followupsRepository: IDentalFollowupsRepository;
    labelsRepository: IDentalLabelsRepository;
    laboratoriesRepository: IDentalLaboratoriesRepository;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    usersRepository: Pick<IUsersRepository, 'findById'>;
    appointmentsRepository: Pick<IAppointmentsRepository, 'findById'>;
    financialOrdersRepository: Pick<IFinancialOrdersRepository, 'findById'>;
    budgetsRepository?: Pick<IPatientBudgetsRepository, 'findPendingDentalBudgets'>;
    userPermissionsProvider: Pick<IUserPermissionsProvider, 'getPermissions'>;
    patientAccessPolicy?: Pick<PatientAccessPolicy, 'assertCanAccessPatient' | 'resolveListScope'>;
    auditLogger?: IAuditLogger;
}

const READ_ANY_FINANCIAL_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE];

const READ_APPOINTMENT_PERMISSIONS: readonly string[] = [
    PERMISSIONS.ALL,
    PERMISSIONS.APPOINTMENTS_SHOW,
    PERMISSIONS.APPOINTMENTS_SHOW_ALL,
    PERMISSIONS.APPOINTMENTS_CREATE,
    PERMISSIONS.APPOINTMENTS_UPDATE,
    PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE,
];

function formatList(values: readonly string[]): string | null {
    return values.length > 0 ? values.join(', ') : null;
}

function normalizeNullableText(value: string | null | undefined): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

const STAGES_REQUIRING_DATES: ReadonlySet<string> = new Set(['sent', 'lab', 'scheduled', 'done']);

function validateFollowUpDates(stage: string, sentDate: string | null, deliveryDueDate: string | null): void {
    if (STAGES_REQUIRING_DATES.has(stage) && (!sentDate || !deliveryDueDate)) {
        throw new AppError('Informe a data de envio e o prazo de entrega para mover o serviço para Envio ou etapas seguintes.', 400, 'DENTAL_FOLLOWUP_DATES_REQUIRED');
    }
    if (sentDate && deliveryDueDate && deliveryDueDate < sentDate) {
        throw new AppError('O prazo de entrega não pode ser anterior à data de envio.', 400, 'DENTAL_FOLLOWUP_INVALID_DATES');
    }
}

export class DentalFollowupsService {
    private readonly auditLogger: IAuditLogger;

    constructor(private readonly deps: DentalFollowupsServiceDeps) {
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
    }

    private async getActorName(actorId: string): Promise<string> {
        const user = await this.deps.usersRepository.findById(actorId);
        if (!user) {
            return 'Usuário';
        }
        const fullName = `${user.firstName} ${user.lastName}`.trim();
        return fullName || user.email;
    }

    private async assertPatientAccess(actorId: string, patientId: string | null, operation: string): Promise<void> {
        if (!patientId || !this.deps.patientAccessPolicy) {
            return;
        }
        await this.deps.patientAccessPolicy.assertCanAccessPatient(actorId, patientId, operation);
    }

    private async validatePatient(patientId: string, actorId: string, operation: string): Promise<{ id: string; name: string }> {
        await this.assertPatientAccess(actorId, patientId, operation);
        const patient = await this.deps.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 400, 'DENTAL_FOLLOWUP_PATIENT_NOT_FOUND');
        }
        return { id: patient.id, name: patient.fullName };
    }

    private async validateProfessional(professionalId: string): Promise<{ id: string; name: string }> {
        const professional = await this.deps.usersRepository.findById(professionalId);
        if (!professional || !professional.isActive) {
            throw new AppError('Profissional não encontrado ou inativo.', 400, 'DENTAL_FOLLOWUP_PROFESSIONAL_NOT_FOUND');
        }
        return { id: professional.id, name: `${professional.firstName} ${professional.lastName}`.trim() };
    }

    private async validateDentalService(serviceId: string): Promise<{ id: string; name: string }> {
        const service = await this.deps.followupsRepository.findDentalServiceById(serviceId);
        if (!service) {
            throw new AppError('Selecione um serviço odontológico ativo do tipo Odontologia.', 400, 'DENTAL_FOLLOWUP_SERVICE_NOT_FOUND');
        }
        return { id: service.id, name: service.name };
    }

    private async validateLabel(labelId: string | null): Promise<{ id: string | null; name: string | null; color: string | null }> {
        if (labelId === null) {
            return { id: null, name: null, color: null };
        }
        const label = await this.deps.labelsRepository.findById(labelId);
        if (!label || !label.isActive) {
            throw new AppError('Rótulo não encontrado ou inativo.', 400, 'DENTAL_FOLLOWUP_LABEL_NOT_FOUND');
        }
        return { id: label.id, name: label.name, color: label.color };
    }

    private async validateLaboratory(laboratoryId: string | null): Promise<{ id: string | null; name: string | null }> {
        if (laboratoryId === null) {
            return { id: null, name: null };
        }
        const laboratory = await this.deps.laboratoriesRepository.findById(laboratoryId);
        if (!laboratory || !laboratory.isActive) {
            throw new AppError('Laboratório não encontrado ou inativo.', 400, 'DENTAL_FOLLOWUP_LABORATORY_NOT_FOUND');
        }
        return { id: laboratory.id, name: laboratory.name };
    }

    private async validateAppointmentLink(record: DentalFollowupRecord, appointmentId: string) {
        const appointment = await this.deps.appointmentsRepository.findById(appointmentId, false);
        if (!appointment) {
            throw new AppError('Consulta não encontrada.', 400, 'DENTAL_FOLLOWUP_APPOINTMENT_NOT_FOUND');
        }
        if (appointment.patientId !== record.patientId) {
            throw new AppError('A consulta vinculada precisa ser do mesmo paciente do serviço.', 400, 'DENTAL_FOLLOWUP_APPOINTMENT_PATIENT_MISMATCH');
        }
        return appointment;
    }

    private async validateFinancialOrderLink(record: DentalFollowupRecord, financialOrderId: string) {
        const order = await this.deps.financialOrdersRepository.findById(financialOrderId);
        if (!order) {
            throw new AppError('Registro financeiro não encontrado.', 400, 'DENTAL_FOLLOWUP_FINANCIAL_ORDER_NOT_FOUND');
        }
        if (order.patientId !== record.patientId) {
            throw new AppError('O registro financeiro vinculado precisa ser do mesmo paciente do serviço.', 400, 'DENTAL_FOLLOWUP_FINANCIAL_ORDER_PATIENT_MISMATCH');
        }
        return order;
    }

    private toSummary(row: DentalFollowupJoinedRow): DentalFollowupSummary {
        return {
            id: row.id,
            patientId: row.patientId,
            patientName: row.patientName,
            professionalId: row.professionalId,
            professionalName: row.professionalName,
            serviceId: row.serviceId,
            serviceName: row.serviceName,
            description: row.description,
            stage: row.stage,
            label: row.labelId && row.labelName && row.labelColor ? { id: row.labelId, name: row.labelName, color: row.labelColor } : null,
            toothCodes: row.toothCodes,
            regions: row.regions,
            color: row.color,
            laboratory:
                row.laboratoryId && row.laboratoryName && row.laboratoryWhatsappPhone
                    ? { id: row.laboratoryId, name: row.laboratoryName, whatsappPhone: row.laboratoryWhatsappPhone }
                    : null,
            sentDate: row.sentDate,
            deliveryDueDate: row.deliveryDueDate,
            isOverdue: row.isOverdue,
            hasAppointment: Boolean(row.appointmentId),
            hasFinancialOrder: Boolean(row.financialOrderId),
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
        };
    }

    private async buildDetail(row: DentalFollowupJoinedRow, actorId: string): Promise<DentalFollowupDetail> {
        const [notes, history, permissions] = await Promise.all([
            this.deps.followupsRepository.findNotesByFollowupId(row.id),
            this.deps.followupsRepository.findHistoryByFollowupId(row.id),
            this.deps.userPermissionsProvider.getPermissions(actorId),
        ]);

        const canReadAnyAppointment = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.APPOINTMENTS_SHOW_ALL);
        const canReadOwnAppointment = READ_APPOINTMENT_PERMISSIONS.some((permission) => permissions.includes(permission));
        let canReadAppointment = canReadAnyAppointment;
        let appointment: DentalFollowupDetail['appointment'] = null;
        if (row.appointmentId && (canReadAnyAppointment || canReadOwnAppointment)) {
            const record = await this.deps.appointmentsRepository.findById(row.appointmentId, false);
            if (record && (canReadAnyAppointment || record.professionalId === actorId)) {
                canReadAppointment = true;
                appointment = {
                    id: record.id,
                    startsAt: record.startsAt.toISOString(),
                    endsAt: record.endsAt.toISOString(),
                    status: record.status,
                    type: record.type,
                    professionalName: record.professionalName,
                };
            }
        }

        const canReadAnyFinancial = READ_ANY_FINANCIAL_PERMISSIONS.some((permission) => permissions.includes(permission));
        let canReadFinancial = canReadAnyFinancial;
        let financialOrder: DentalFollowupDetail['financialOrder'] = null;
        if (row.financialOrderId) {
            const order = await this.deps.financialOrdersRepository.findById(row.financialOrderId);
            if (order) {
                const canReadOwn = permissions.includes(PERMISSIONS.FINANCIAL_SHOW) && order.items.some((item) => item.professionalId === actorId);
                if (canReadAnyFinancial || canReadOwn) {
                    canReadFinancial = true;
                    financialOrder = {
                        id: order.id,
                        status: order.status,
                        totalCents: order.grossTotalCents,
                        totalPaidCents: order.totalPaidCents,
                    };
                }
            }
        }

        const sanitizedHistory = history.map((entry) => {
            if (!entry.metadata) return entry;
            const hasAppointmentMeta = 'appointment' in entry.metadata && !canReadAppointment;
            const rawFinancialMeta = entry.metadata.financialOrder;
            const historicalOrderId =
                typeof rawFinancialMeta === 'object' && rawFinancialMeta !== null && 'id' in rawFinancialMeta
                    ? String((rawFinancialMeta as { id?: unknown }).id ?? '')
                    : '';
            const canSeeHistoricalOrder = canReadAnyFinancial || (canReadFinancial && Boolean(row.financialOrderId) && historicalOrderId === row.financialOrderId);
            const hasFinancialMeta = 'financialOrder' in entry.metadata && !canSeeHistoricalOrder;
            if (!hasAppointmentMeta && !hasFinancialMeta) return entry;
            const nextMetadata = { ...entry.metadata };
            if (hasAppointmentMeta) delete nextMetadata.appointment;
            if (hasFinancialMeta) delete nextMetadata.financialOrder;
            return { ...entry, metadata: nextMetadata };
        });

        return {
            ...this.toSummary(row),
            labInstructions: row.labInstructions,
            appointment,
            financialOrder,
            notes,
            history: sanitizedHistory,
        };
    }

    async getBoard(filters: DentalFollowupBoardFilters, actorId: string): Promise<{ cases: DentalFollowupSummary[] }> {
        assertActorId(actorId);
        const accessScope = this.deps.patientAccessPolicy ? await this.deps.patientAccessPolicy.resolveListScope(actorId) : undefined;
        const rows = await this.deps.followupsRepository.findBoard(filters, accessScope);
        return { cases: rows.map((row) => this.toSummary(row)) };
    }

    async listUnapprovedBudgets(
        query: DentalFollowupUnapprovedBudgetsListQuery,
        actorId: string,
    ): Promise<UnapprovedDentalBudgetsListResult> {
        assertActorId(actorId);
        const permissions = await this.deps.userPermissionsProvider.getPermissions(actorId);
        const canReadBudgets = [PERMISSIONS.ALL, PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.BUDGETS_MANAGE_ALL].some((permission) =>
            permissions.includes(permission),
        );
        if (!canReadBudgets) {
            throw new AppError('Acesso negado. Você não possui permissão para visualizar orçamentos.', 403);
        }
        if (!this.deps.budgetsRepository) {
            return { budgets: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 1 } };
        }
        const isBudgetMaster = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.BUDGETS_MANAGE_ALL);
        const patientAccessScope = this.deps.patientAccessPolicy ? await this.deps.patientAccessPolicy.resolveListScope(actorId) : undefined;
        const { rows, total } = await this.deps.budgetsRepository.findPendingDentalBudgets({
            patient: query.patient,
            treatment: query.treatment,
            page: query.page,
            limit: query.limit,
            scope: isBudgetMaster ? { scope: 'all' } : { scope: 'scoped', actorId },
            patientAccessScope,
        });
        const canDiscount = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.FINANCIAL_DISCOUNT);
        const budgets = rows.map(({ record, patientName }) => {
            const { budget } = record;
            const realizanteIds = record.items.map((item) => item.professionalId).filter((id): id is string => Boolean(id));
            const capabilities = resolveBudgetCapabilities(
                {
                    createdById: budget.createdById,
                    responsibleProfessionalId: budget.responsibleProfessionalId,
                    realizanteProfessionalIds: realizanteIds,
                },
                actorId,
                permissions,
            );
            const dentalItems = record.items
                .filter((item) => isDentalServiceType(item.serviceType))
                .map((item) => ({
                    id: item.id,
                    serviceId: item.serviceId,
                    serviceName: item.serviceName,
                    professionalName: item.professionalName,
                    toothCodes: item.regions.filter((region) => region.kind === 'tooth').map((region) => region.code),
                    regions: item.regions
                        .filter((region) => region.kind === 'region')
                        .map((region) => DENTAL_REGION_LABELS[region.code as DentalRegionCode] ?? region.code),
                }));
            return {
                id: budget.id,
                patientId: budget.patientId,
                patientName,
                number: budget.number,
                description: budget.description,
                issueDate: budget.issueDate,
                dueDate: budget.dueDate,
                responsibleProfessionalName: budget.responsibleProfessionalName,
                totalCents: budget.totalCents,
                discountCents: budget.discountCents,
                itemsCount: record.items.length,
                dentalItemsCount: dentalItems.length,
                dentalItems,
                capabilities,
                canApprove: capabilities.canManage && (budget.discountCents === 0 || canDiscount),
            };
        });
        return {
            budgets,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit) || 1,
            },
        };
    }

    async getOptions(actorId: string): Promise<DentalFollowupOptions> {
        assertActorId(actorId);
        const [professionals, services, laboratories, labels] = await Promise.all([
            this.deps.followupsRepository.listActiveProfessionals(),
            this.deps.followupsRepository.listDentalServices(),
            this.deps.laboratoriesRepository.findAllWithUsage(),
            this.deps.labelsRepository.findAllWithUsage(),
        ]);
        return { professionals, services, laboratories, labels };
    }

    async getProfessionalSummary(actorId: string): Promise<{ summary: DentalFollowupProfessionalSummary }> {
        assertActorId(actorId);
        const countsByStage = await this.deps.followupsRepository.countByStageForProfessional(actorId);
        const total = Object.values(countsByStage).reduce((acc, count) => acc + count, 0);
        const completed = countsByStage.done;
        return {
            summary: {
                total,
                inProgress: Math.max(total - completed, 0),
                completed,
                countsByStage,
            },
        };
    }

    async getById(id: string, actorId: string): Promise<{ case: DentalFollowupDetail }> {
        assertActorId(actorId);
        const row = await this.deps.followupsRepository.findJoinedById(id);
        if (!row) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        if (row.professionalId !== actorId) {
            await this.assertPatientAccess(actorId, row.patientId, 'dental_followup_show');
        }
        return { case: await this.buildDetail(row, actorId) };
    }

    async create(input: CreateDentalFollowupInput, actorId: string): Promise<{ case: DentalFollowupDetail }> {
        assertActorId(actorId);
        const [patient, professional, service, actorName] = await Promise.all([
            this.validatePatient(input.patientId, actorId, 'dental_followup_create'),
            this.validateProfessional(input.professionalId),
            this.validateDentalService(input.serviceId),
            this.getActorName(actorId),
        ]);

        const created = await this.deps.followupsRepository.transaction(async (tx) => {
            const record = await this.deps.followupsRepository.create(
                {
                    patientId: patient.id,
                    patientName: patient.name,
                    professionalId: professional.id,
                    professionalName: professional.name,
                    serviceId: service.id,
                    serviceName: service.name,
                    description: input.description,
                    createdById: actorId,
                },
                tx,
            );
            await this.deps.followupsRepository.createHistory(
                {
                    followupId: record.id,
                    actorId,
                    actorName,
                    action: 'created',
                },
                tx,
            );
            return record;
        });

        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_CREATED,
            entityType: 'dental_followup',
            entityId: created.id,
            subjectId: created.patientId,
            metadata: { stage: created.stage, serviceName: created.serviceName },
        });

        const row = await this.deps.followupsRepository.findJoinedById(created.id);
        if (!row) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        return { case: await this.buildDetail(row, actorId) };
    }

    async update(id: string, input: UpdateDentalFollowupInput, actorId: string): Promise<{ case: DentalFollowupDetail }> {
        assertActorId(actorId);
        const existingRow = await this.deps.followupsRepository.findJoinedById(id);
        if (!existingRow) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        if (existingRow.professionalId !== actorId) {
            await this.assertPatientAccess(actorId, existingRow.patientId, 'dental_followup_update');
        }
        const actorName = await this.getActorName(actorId);

        const changed = await this.deps.followupsRepository.transaction(async (tx) => {
            const record = await this.deps.followupsRepository.findRecordByIdForUpdate(id, tx);
            if (!record) {
                throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
            }
            if (record.professionalId !== actorId) {
                await this.assertPatientAccess(actorId, record.patientId, 'dental_followup_update_stage');
            }
            if (input.expectedUpdatedAt && record.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
                throw new AppError('Este serviço foi alterado por outro usuário. Atualize o quadro antes de salvar.', 409, 'DENTAL_FOLLOWUP_CONFLICT');
            }

            const changes: DentalFollowupHistoryChange[] = [];
            const pushChange = (field: string, label: string, from: string | null, to: string | null) => {
                if (from !== to) {
                    changes.push({ field, label, from, to });
                }
            };

            const updateData: Parameters<IDentalFollowupsRepository['update']>[1] = { updatedById: actorId };

            if (input.patientId !== undefined && input.patientId !== record.patientId) {
                if (record.appointmentId || record.financialOrderId) {
                    throw new AppError(
                        'Remova os vínculos de agendamento e lançamento financeiro antes de alterar o paciente deste caso.',
                        409,
                        'DENTAL_FOLLOWUP_PATIENT_LINKED',
                    );
                }
                const patient = await this.validatePatient(input.patientId, actorId, 'dental_followup_update');
                updateData.patientId = patient.id;
                updateData.patientName = patient.name;
                pushChange('patientId', 'Paciente', existingRow.patientName, patient.name);
            }

            if (input.professionalId !== undefined && input.professionalId !== record.professionalId) {
                const professional = await this.validateProfessional(input.professionalId);
                updateData.professionalId = professional.id;
                updateData.professionalName = professional.name;
                pushChange('professionalId', 'Profissional', existingRow.professionalName, professional.name);
            }

            if (input.serviceId !== undefined && input.serviceId !== record.serviceId) {
                const service = await this.validateDentalService(input.serviceId);
                updateData.serviceId = service.id;
                updateData.serviceName = service.name;
                pushChange('serviceId', 'Serviço', existingRow.serviceName, service.name);
            }

            if (input.description !== undefined && input.description !== record.description) {
                const description = input.description.trim();
                updateData.description = description;
                pushChange('description', 'Descrição', record.description, description);
            }

            if (input.labelId !== undefined && input.labelId !== record.labelId) {
                const label = await this.validateLabel(input.labelId);
                updateData.labelId = label.id;
                pushChange('labelId', 'Rótulo', existingRow.labelName, label.name);
            }

            if (input.toothCodes !== undefined) {
                const toothCodes = normalizeToothCodes(input.toothCodes);
                if (toothCodes.length > MAX_TOOTH_CODES) {
                    throw new AppError(`Máximo de ${MAX_TOOTH_CODES} dentes por serviço.`, 400, 'DENTAL_FOLLOWUP_TOO_MANY_TEETH');
                }
                const invalid = toothCodes.find((code) => !isValidFdiToothCode(code));
                if (invalid) {
                    throw new AppError(`Código de dente inválido: ${invalid}. Use o padrão FDI.`, 400, 'DENTAL_FOLLOWUP_INVALID_TOOTH');
                }
                if (JSON.stringify(toothCodes) !== JSON.stringify(record.toothCodes ?? [])) {
                    updateData.toothCodes = toothCodes;
                    pushChange('toothCodes', 'Dentes', formatList(record.toothCodes ?? []), formatList(toothCodes));
                }
            }

            if (input.regions !== undefined) {
                const regions = normalizeRegions(input.regions);
                if (regions.length > MAX_REGIONS) {
                    throw new AppError(`Máximo de ${MAX_REGIONS} regiões por serviço.`, 400, 'DENTAL_FOLLOWUP_TOO_MANY_REGIONS');
                }
                if (regions.some((region) => region.length > MAX_REGION_LENGTH)) {
                    throw new AppError(`Cada região deve ter no máximo ${MAX_REGION_LENGTH} caracteres.`, 400, 'DENTAL_FOLLOWUP_INVALID_REGION');
                }
                if (JSON.stringify(regions) !== JSON.stringify(record.regions ?? [])) {
                    updateData.regions = regions;
                    pushChange('regions', 'Regiões', formatList(record.regions ?? []), formatList(regions));
                }
            }

            if (input.color !== undefined) {
                const color = normalizeHexColor(input.color);
                if (color === undefined) {
                    throw new AppError('Informe uma cor hexadecimal válida (ex.: #F59E0B).', 400, 'DENTAL_FOLLOWUP_INVALID_COLOR');
                }
                if (color !== record.color) {
                    updateData.color = color;
                    pushChange('color', 'Cor', record.color, color);
                }
            }

            if (input.laboratoryId !== undefined && input.laboratoryId !== record.laboratoryId) {
                const laboratory = await this.validateLaboratory(input.laboratoryId);
                updateData.laboratoryId = laboratory.id;
                updateData.laboratoryName = laboratory.name;
                pushChange('laboratoryId', 'Laboratório', existingRow.laboratoryName, laboratory.name);
            }

            if (input.labInstructions !== undefined) {
                const instructions = normalizeNullableText(input.labInstructions);
                if (instructions !== record.labInstructions) {
                    updateData.labInstructions = instructions;
                    pushChange('labInstructions', 'Instruções para o laboratório', record.labInstructions, instructions);
                }
            }

            const nextSentDate = input.sentDate !== undefined ? input.sentDate : record.sentDate;
            const nextDeliveryDueDate = input.deliveryDueDate !== undefined ? input.deliveryDueDate : record.deliveryDueDate;
            validateFollowUpDates(record.stage, nextSentDate, nextDeliveryDueDate);

            if (input.sentDate !== undefined && input.sentDate !== record.sentDate) {
                updateData.sentDate = input.sentDate;
                pushChange('sentDate', 'Data de envio', record.sentDate, input.sentDate);
            }

            if (input.deliveryDueDate !== undefined && input.deliveryDueDate !== record.deliveryDueDate) {
                updateData.deliveryDueDate = input.deliveryDueDate;
                pushChange('deliveryDueDate', 'Prazo de entrega', record.deliveryDueDate, input.deliveryDueDate);
            }

            if (changes.length === 0) {
                return false;
            }

            await this.deps.followupsRepository.update(id, updateData, tx);
            await this.deps.followupsRepository.createHistory(
                {
                    followupId: id,
                    actorId,
                    actorName,
                    action: 'details_updated',
                    metadata: { changes },
                },
                tx,
            );
            return true;
        });

        if (changed) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_UPDATED,
                entityType: 'dental_followup',
                entityId: id,
                subjectId: existingRow.patientId,
            });
        }

        const row = await this.deps.followupsRepository.findJoinedById(id);
        if (!row) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        return { case: await this.buildDetail(row, actorId) };
    }

    async updateStage(id: string, input: UpdateDentalFollowupStageInput, actorId: string): Promise<{ case: DentalFollowupSummary }> {
        assertActorId(actorId);
        const actorName = await this.getActorName(actorId);

        const changed = await this.deps.followupsRepository.transaction(async (tx) => {
            const record = await this.deps.followupsRepository.findRecordByIdForUpdate(id, tx);
            if (!record) {
                throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
            }
            if (record.professionalId !== actorId) {
                await this.assertPatientAccess(actorId, record.patientId, 'dental_followup_update_stage');
            }
            if (input.expectedUpdatedAt && record.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
                throw new AppError('Este serviço foi alterado por outro usuário. Atualize o quadro antes de mover.', 409, 'DENTAL_FOLLOWUP_CONFLICT');
            }
            const nextSentDate = input.sentDate !== undefined ? input.sentDate : record.sentDate;
            const nextDeliveryDueDate = input.deliveryDueDate !== undefined ? input.deliveryDueDate : record.deliveryDueDate;

            if (record.stage === input.stage) {
                return false;
            }
            validateFollowUpDates(input.stage, nextSentDate, nextDeliveryDueDate);
            const stageChanges: DentalFollowupHistoryChange[] = [];
            if (input.sentDate !== undefined && input.sentDate !== record.sentDate) {
                stageChanges.push({
                    field: 'sentDate',
                    label: 'Data de envio',
                    from: record.sentDate,
                    to: input.sentDate,
                });
            }
            if (input.deliveryDueDate !== undefined && input.deliveryDueDate !== record.deliveryDueDate) {
                stageChanges.push({
                    field: 'deliveryDueDate',
                    label: 'Prazo de entrega',
                    from: record.deliveryDueDate,
                    to: input.deliveryDueDate,
                });
            }
            await this.deps.followupsRepository.updateStage(
                id,
                {
                    stage: input.stage,
                    sentDate: input.sentDate,
                    deliveryDueDate: input.deliveryDueDate,
                },
                actorId,
                tx,
            );
            await this.deps.followupsRepository.createHistory(
                {
                    followupId: id,
                    actorId,
                    actorName,
                    action: 'stage_changed',
                    fromStage: record.stage,
                    toStage: input.stage,
                    metadata: stageChanges.length > 0 ? { changes: stageChanges } : {},
                },
                tx,
            );
            return { fromStage: record.stage, toStage: input.stage };
        });

        if (changed) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_STAGE_CHANGED,
                entityType: 'dental_followup',
                entityId: id,
                metadata: changed,
            });
        }

        const row = await this.deps.followupsRepository.findJoinedById(id);
        if (!row) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        return { case: this.toSummary(row) };
    }

    async updateLinks(id: string, input: UpdateDentalFollowupLinksInput, actorId: string): Promise<{ case: DentalFollowupDetail }> {
        assertActorId(actorId);
        const [actorName, permissions] = await Promise.all([
            this.getActorName(actorId),
            this.deps.userPermissionsProvider.getPermissions(actorId),
        ]);
        const canReadAnyAppointment = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.APPOINTMENTS_SHOW_ALL);
        const canReadOwnAppointment = READ_APPOINTMENT_PERMISSIONS.some((permission) => permissions.includes(permission));
        const canReadAnyFinancial = READ_ANY_FINANCIAL_PERMISSIONS.some((permission) => permissions.includes(permission));
        const canReadOwnFinancial = permissions.includes(PERMISSIONS.FINANCIAL_SHOW);

        const changed = await this.deps.followupsRepository.transaction(async (tx) => {
            const record = await this.deps.followupsRepository.findRecordByIdForUpdate(id, tx);
            if (!record) {
                throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
            }
            if (record.professionalId !== actorId) {
                await this.assertPatientAccess(actorId, record.patientId, 'dental_followup_update_links');
            }

            let hasChanges = false;
            const linkUpdate: { appointmentId?: string | null; financialOrderId?: string | null } = {};

            if (input.appointmentId !== undefined && input.appointmentId !== record.appointmentId) {
                if (input.appointmentId === null) {
                    linkUpdate.appointmentId = null;
                    await this.deps.followupsRepository.createHistory(
                        {
                            followupId: id,
                            actorId,
                            actorName,
                            action: 'details_updated',
                            metadata: {
                                changes: [
                                    {
                                        field: 'appointmentId',
                                        label: 'Consulta',
                                        from: record.appointmentId,
                                        to: null,
                                    },
                                ],
                            },
                        },
                        tx,
                    );
                } else {
                    if (!canReadAnyAppointment && !canReadOwnAppointment) {
                        throw new AppError('Acesso negado. Você não possui permissão para vincular agendamentos.', 403, 'FORBIDDEN');
                    }
                    const appointment = await this.validateAppointmentLink(record, input.appointmentId);
                    if (!canReadAnyAppointment && appointment.professionalId !== actorId) {
                        throw new AppError('Acesso negado. Você não possui permissão para vincular este agendamento.', 403, 'FORBIDDEN');
                    }
                    linkUpdate.appointmentId = appointment.id;
                    await this.deps.followupsRepository.createHistory(
                        {
                            followupId: id,
                            actorId,
                            actorName,
                            action: 'appointment_linked',
                            metadata: {
                                appointment: {
                                    id: appointment.id,
                                    startsAt: appointment.startsAt.toISOString(),
                                    endsAt: appointment.endsAt.toISOString(),
                                    status: appointment.status,
                                    professionalName: appointment.professionalName,
                                },
                            },
                        },
                        tx,
                    );
                }
                hasChanges = true;
            }

            if (input.financialOrderId !== undefined && input.financialOrderId !== record.financialOrderId) {
                if (input.financialOrderId === null) {
                    linkUpdate.financialOrderId = null;
                    await this.deps.followupsRepository.createHistory(
                        {
                            followupId: id,
                            actorId,
                            actorName,
                            action: 'details_updated',
                            metadata: {
                                changes: [
                                    {
                                        field: 'financialOrderId',
                                        label: 'Registro financeiro',
                                        from: record.financialOrderId,
                                        to: null,
                                    },
                                ],
                            },
                        },
                        tx,
                    );
                } else {
                    if (!canReadAnyFinancial && !canReadOwnFinancial) {
                        throw new AppError('Acesso negado. Você não possui permissão para vincular registros financeiros.', 403, 'FORBIDDEN');
                    }
                    const order = await this.validateFinancialOrderLink(record, input.financialOrderId);
                    if (!canReadAnyFinancial && !order.items.some((item) => item.professionalId === actorId)) {
                        throw new AppError('Acesso negado. Você não possui permissão para vincular este registro financeiro.', 403, 'FORBIDDEN');
                    }
                    linkUpdate.financialOrderId = order.id;
                    await this.deps.followupsRepository.createHistory(
                        {
                            followupId: id,
                            actorId,
                            actorName,
                            action: 'financial_order_linked',
                            metadata: {
                                financialOrder: {
                                    id: order.id,
                                    status: order.status,
                                    totalCents: order.grossTotalCents,
                                    totalPaidCents: order.totalPaidCents,
                                },
                            },
                        },
                        tx,
                    );
                }
                hasChanges = true;
            }

            if (!hasChanges) {
                return false;
            }
            await this.deps.followupsRepository.updateLinks(id, linkUpdate, actorId, tx);
            return true;
        });

        if (changed) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_LINKS_UPDATED,
                entityType: 'dental_followup',
                entityId: id,
            });
        }

        const row = await this.deps.followupsRepository.findJoinedById(id);
        if (!row) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        return { case: await this.buildDetail(row, actorId) };
    }

    async addNote(id: string, input: CreateDentalFollowupNoteInput, actorId: string): Promise<{ note: DentalFollowupNoteView }> {
        assertActorId(actorId);
        const record = await this.deps.followupsRepository.findRecordById(id);
        if (!record) {
            throw new AppError('Serviço do FollowUp Odontológico não encontrado.', 404, 'DENTAL_FOLLOWUP_NOT_FOUND');
        }
        if (record.professionalId !== actorId) {
            await this.assertPatientAccess(actorId, record.patientId, 'dental_followup_add_note');
        }
        const actorName = await this.getActorName(actorId);
        const created = await this.deps.followupsRepository.createNote({
            followupId: id,
            authorId: actorId,
            authorName: actorName,
            content: input.content,
        });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_NOTE_ADDED,
            entityType: 'dental_followup',
            entityId: id,
            subjectId: record.patientId,
        });
        return {
            note: {
                id: created.id,
                authorId: created.authorId,
                authorName: created.authorName,
                content: created.content,
                createdAt: created.createdAt.toISOString(),
            },
        };
    }

    private normalizeLabelName(name: string): string {
        return capitalizeWords(name.trim());
    }

    async createLabel(input: CreateDentalLabelInput, actorId: string): Promise<{ label: { id: string; name: string; color: string; usageCount: number } }> {
        assertActorId(actorId);
        const name = this.normalizeLabelName(input.name);
        const color = normalizeHexColor(input.color);
        if (color === undefined || color === null) {
            throw new AppError('Informe uma cor hexadecimal válida (ex.: #F59E0B).', 400, 'DENTAL_LABEL_INVALID_COLOR');
        }
        const existing = await this.deps.labelsRepository.findByNameInsensitive(name);
        if (existing) {
            throw new AppError('Já existe um rótulo com este nome.', 409, 'DENTAL_LABEL_NAME_CONFLICT');
        }
        const created = await this.deps.labelsRepository.create({ name, color, createdById: actorId });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABEL_CREATED,
            entityType: 'dental_label',
            entityId: created.id,
            metadata: { name, color },
        });
        return { label: { id: created.id, name: created.name, color: created.color, usageCount: 0 } };
    }

    async updateLabel(id: string, input: UpdateDentalLabelInput, actorId: string): Promise<{ label: DentalLabelRecord }> {
        assertActorId(actorId);
        const existing = await this.deps.labelsRepository.findById(id);
        if (!existing) {
            throw new AppError('Rótulo não encontrado.', 404, 'DENTAL_LABEL_NOT_FOUND');
        }
        let name: string | undefined;
        if (input.name !== undefined) {
            name = this.normalizeLabelName(input.name);
            if (name.toLowerCase() !== existing.name.toLowerCase()) {
                const conflict = await this.deps.labelsRepository.findByNameInsensitive(name, id);
                if (conflict) {
                    throw new AppError('Já existe um rótulo com este nome.', 409, 'DENTAL_LABEL_NAME_CONFLICT');
                }
            }
        }
        let color: string | undefined;
        if (input.color !== undefined) {
            const normalized = normalizeHexColor(input.color);
            if (normalized === undefined || normalized === null) {
                throw new AppError('Informe uma cor hexadecimal válida (ex.: #F59E0B).', 400, 'DENTAL_LABEL_INVALID_COLOR');
            }
            color = normalized;
        }
        const updated = await this.deps.labelsRepository.update(id, { name, color, updatedById: actorId });
        if (!updated) {
            throw new AppError('Rótulo não encontrado.', 404, 'DENTAL_LABEL_NOT_FOUND');
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABEL_UPDATED,
            entityType: 'dental_label',
            entityId: id,
        });
        return { label: updated };
    }

    async deleteLabel(id: string, actorId: string): Promise<{ affectedFollowups: number }> {
        assertActorId(actorId);
        const actorName = await this.getActorName(actorId);
        const result = await this.deps.followupsRepository.transaction(async (tx) => {
            const label = await this.deps.labelsRepository.findById(id, tx);
            if (!label) {
                throw new AppError('Rótulo não encontrado.', 404, 'DENTAL_LABEL_NOT_FOUND');
            }
            const affected = await this.deps.followupsRepository.findRecordsByLabelId(id, tx);
            for (const record of affected) {
                await this.deps.followupsRepository.update(record.id, { labelId: null, updatedById: actorId }, tx);
                await this.deps.followupsRepository.createHistory(
                    {
                        followupId: record.id,
                        actorId,
                        actorName,
                        action: 'details_updated',
                        metadata: {
                            changes: [{ field: 'labelId', label: 'Rótulo', from: label.name, to: null }],
                        },
                    },
                    tx,
                );
            }
            await this.deps.labelsRepository.delete(id, tx);
            return { affectedFollowups: affected.length, name: label.name };
        });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABEL_DELETED,
            entityType: 'dental_label',
            entityId: id,
            metadata: { name: result.name, affectedFollowups: result.affectedFollowups },
        });
        return { affectedFollowups: result.affectedFollowups };
    }

    private normalizeLaboratoryName(name: string): string {
        return name.trim();
    }

    async createLaboratory(input: CreateDentalLaboratoryInput, actorId: string): Promise<{ laboratory: { id: string; name: string; whatsappPhone: string; usageCount: number } }> {
        assertActorId(actorId);
        const name = this.normalizeLaboratoryName(input.name);
        const whatsappPhone = normalizeBrazilianPhoneDigits(input.whatsappPhone);
        if (!whatsappPhone) {
            throw new AppError('Informe um WhatsApp brasileiro válido com DDD.', 400, 'DENTAL_LABORATORY_INVALID_PHONE');
        }
        const existing = await this.deps.laboratoriesRepository.findByNameInsensitive(name);
        if (existing) {
            throw new AppError('Já existe um laboratório com este nome.', 409, 'DENTAL_LABORATORY_NAME_CONFLICT');
        }
        const created = await this.deps.laboratoriesRepository.create({ name, whatsappPhone, createdById: actorId });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABORATORY_CREATED,
            entityType: 'dental_laboratory',
            entityId: created.id,
            metadata: { name },
        });
        return { laboratory: { id: created.id, name: created.name, whatsappPhone: created.whatsappPhone, usageCount: 0 } };
    }

    async updateLaboratory(id: string, input: UpdateDentalLaboratoryInput, actorId: string): Promise<{ laboratory: DentalLaboratoryRecord }> {
        assertActorId(actorId);
        const existing = await this.deps.laboratoriesRepository.findById(id);
        if (!existing) {
            throw new AppError('Laboratório não encontrado.', 404, 'DENTAL_LABORATORY_NOT_FOUND');
        }
        let name: string | undefined;
        if (input.name !== undefined) {
            name = this.normalizeLaboratoryName(input.name);
            if (name.toLowerCase() !== existing.name.toLowerCase()) {
                const conflict = await this.deps.laboratoriesRepository.findByNameInsensitive(name, id);
                if (conflict) {
                    throw new AppError('Já existe um laboratório com este nome.', 409, 'DENTAL_LABORATORY_NAME_CONFLICT');
                }
            }
        }
        let whatsappPhone: string | undefined;
        if (input.whatsappPhone !== undefined) {
            const normalized = normalizeBrazilianPhoneDigits(input.whatsappPhone);
            if (!normalized) {
                throw new AppError('Informe um WhatsApp brasileiro válido com DDD.', 400, 'DENTAL_LABORATORY_INVALID_PHONE');
            }
            whatsappPhone = normalized;
        }
        const updated = await this.deps.followupsRepository.transaction(async (tx) => {
            const result = await this.deps.laboratoriesRepository.update(id, { name, whatsappPhone, updatedById: actorId }, tx);
            if (!result) {
                throw new AppError('Laboratório não encontrado.', 404, 'DENTAL_LABORATORY_NOT_FOUND');
            }
            if (name !== undefined && name !== existing.name) {
                await this.deps.followupsRepository.updateLaboratorySnapshot(id, name, tx);
            }
            return result;
        });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABORATORY_UPDATED,
            entityType: 'dental_laboratory',
            entityId: id,
        });
        return { laboratory: updated };
    }

    async deleteLaboratory(id: string, actorId: string): Promise<{ affectedFollowups: number }> {
        assertActorId(actorId);
        const actorName = await this.getActorName(actorId);
        const result = await this.deps.followupsRepository.transaction(async (tx) => {
            const laboratory = await this.deps.laboratoriesRepository.findById(id, tx);
            if (!laboratory) {
                throw new AppError('Laboratório não encontrado.', 404, 'DENTAL_LABORATORY_NOT_FOUND');
            }
            const affected = await this.deps.followupsRepository.findRecordsByLaboratoryId(id, tx);
            for (const record of affected) {
                await this.deps.followupsRepository.update(record.id, { laboratoryId: null, laboratoryName: null, updatedById: actorId }, tx);
                await this.deps.followupsRepository.createHistory(
                    {
                        followupId: record.id,
                        actorId,
                        actorName,
                        action: 'details_updated',
                        metadata: {
                            changes: [{ field: 'laboratoryId', label: 'Laboratório', from: laboratory.name, to: null }],
                        },
                    },
                    tx,
                );
            }
            await this.deps.laboratoriesRepository.delete(id, tx);
            return { affectedFollowups: affected.length, name: laboratory.name };
        });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.DENTAL_LABORATORY_DELETED,
            entityType: 'dental_laboratory',
            entityId: id,
            metadata: { name: result.name, affectedFollowups: result.affectedFollowups },
        });
        return { affectedFollowups: result.affectedFollowups };
    }
}
