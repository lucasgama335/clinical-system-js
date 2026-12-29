import { formatProfessionalCouncilLabel } from '@/common/constants/health-councils';
import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import type { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { DocumentSignatureDeleteGuard, DocumentSignatureSummaryDTO, DocumentSignatureSummaryProvider } from '@/modules/document-signatures/document-signatures.types';
import type { IClinicalServicesRepository } from '@/modules/financial/repositories/clinical-services.repository';
import type { IPatientOdontogramRepository } from '@/modules/patients/odontogram/patient-odontogram.repository';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { Patient } from '@/modules/patients/registration/patients.types';
import { PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { buildDefaultContractSignatures, renderBudgetContractPdf } from './pdf/budget-contract-pdf';
import {
    buildBudgetSnapshotBlock,
    calculateBudgetTotals,
    calculateAgeFromIsoDate,
    collectRichTextPlainText,
    currentDateInSaoPaulo,
    formatBrl,
    isDentalServiceType,
    isValidDentalRegionCode,
    resolveBudgetCapabilities,
} from './patient-budgets.domain';
import type { IBudgetDentalFollowupGateway, BudgetDentalFollowupItemInput } from './patient-budgets.dental-followup-gateway';
import type { IBudgetFinancialOrderGateway } from './patient-budgets.gateway';
import type { IPatientBudgetContractsRepository, IPatientBudgetsRepository, BudgetItemPersistenceInput } from './patient-budgets.repository';
import { DENTAL_REGION_LABELS } from './patient-budgets.types';
import type { CreatePatientBudgetDTO, RejectPatientBudgetDTO, SavePatientBudgetContractDTO, UpdatePatientBudgetDTO } from './patient-budgets.schemas';
import type {
    BudgetCapabilities,
    BudgetContractEditableInput,
    BudgetContractSnapshotJson,
    BudgetDentalRegionJson,
    DentalRegionCode,
    PatientBudgetContractRow,
    PatientBudgetContractView,
    PatientBudgetDetailView,
    PatientBudgetItemView,
    PatientBudgetListRecord,
    PatientBudgetResponse,
    PatientBudgetsListResponse,
    PatientBudgetSummaryView,
    ResolvedBudgetItem,
} from './patient-budgets.types';

export interface PatientBudgetsServiceDeps {
    budgetsRepository: IPatientBudgetsRepository;
    contractsRepository: IPatientBudgetContractsRepository;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    usersRepository: Pick<IUsersRepository, 'findById'>;
    clinicalServicesRepository: Pick<IClinicalServicesRepository, 'findById'>;
    userPermissionsProvider: IUserPermissionsProvider;
    patientAccessPolicy?: PatientAccessPolicy;
    auditLogger?: IAuditLogger;
    timelineRecorder?: IPatientTimelineRecorder;
    signatureSummaryProvider?: DocumentSignatureSummaryProvider;
    signatureDeleteGuard?: DocumentSignatureDeleteGuard;
    uploadsService?: Pick<UploadsService, 'storeGeneratedFile' | 'releaseUpload' | 'deleteObjectAfterCommit'>;
    financialOrderGateway?: IBudgetFinancialOrderGateway;
    dentalFollowupGateway?: IBudgetDentalFollowupGateway;
    odontogramRepository?: Pick<IPatientOdontogramRepository, 'delete'>;
    now?: () => Date;
}

function userName(user: { firstName: string; lastName: string }): string {
    return `${user.firstName} ${user.lastName}`.trim();
}

function mapItemView(item: PatientBudgetListRecord['items'][number]): PatientBudgetItemView {
    return {
        id: item.id,
        sortOrder: item.sortOrder,
        serviceId: item.serviceId,
        serviceName: item.serviceName,
        category: item.category,
        serviceType: item.serviceType,
        professionalId: item.professionalId,
        professionalName: item.professionalName,
        singleValueForRegions: item.singleValueForRegions,
        totalPriceCents: item.totalPriceCents,
        regions: item.regions ?? [],
    };
}

function mapContractView(contract: PatientBudgetContractRow, signature: DocumentSignatureSummaryDTO | null): PatientBudgetContractView {
    return {
        id: contract.id,
        budgetId: contract.budgetId,
        patientId: contract.patientId,
        title: contract.title,
        content: contract.content,
        snapshot: contract.snapshot,
        allowPatientSignature: contract.allowPatientSignature,
        allowProfessionalSignature: contract.allowProfessionalSignature,
        pdfUploadId: contract.pdfUploadId,
        pdfUrl: contract.pdfUploadId ? buildUploadContentUrl(contract.pdfUploadId) : null,
        generatedAt: contract.generatedAt,
        createdAt: contract.createdAt,
        updatedAt: contract.updatedAt,
        signature,
    };
}

export class PatientBudgetsService {
    private readonly auditLogger: IAuditLogger;
    private readonly timelineRecorder: IPatientTimelineRecorder;
    private readonly now: () => Date;

    constructor(private readonly deps: PatientBudgetsServiceDeps) {
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
        this.timelineRecorder = deps.timelineRecorder ?? noopPatientTimelineRecorder;
        this.now = deps.now ?? (() => new Date());
    }

    private isMaster(permissions: readonly string[]): boolean {
        return permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.BUDGETS_MANAGE_ALL);
    }

    private async assertPatientExists(patientId: string): Promise<Patient> {
        const patient = await this.deps.patientsRepository.findById(patientId);
        if (!patient) throw new AppError('Paciente não encontrado.', 404);
        return patient;
    }

    private async recordDenied(actorId: string, patientId: string, budgetId: string | null, reason: string, operation: string): Promise<void> {
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'patient_budget',
            entityId: budgetId,
            subjectId: patientId,
            metadata: { reason, attemptedOperation: operation },
        });
    }

    private async loadVisibleBudget(
        patientId: string,
        budgetId: string,
        actorId: string,
        mode: 'view' | 'manage',
        operation: string,
    ): Promise<{ record: PatientBudgetListRecord; capabilities: BudgetCapabilities; permissions: readonly string[] }> {
        const permissions = await this.deps.userPermissionsProvider.getPermissions(actorId);
        await this.deps.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, operation);
        const record = await this.deps.budgetsRepository.findById(patientId, budgetId);
        if (!record) throw new AppError('Orçamento não encontrado.', 404);
        const realizanteIds = record.items.map((item) => item.professionalId).filter((id): id is string => Boolean(id));
        const capabilities = resolveBudgetCapabilities(
            {
                createdById: record.budget.createdById,
                responsibleProfessionalId: record.budget.responsibleProfessionalId,
                realizanteProfessionalIds: realizanteIds,
            },
            actorId,
            permissions,
        );
        const allowed = mode === 'view' ? capabilities.canView : capabilities.canManage;
        if (!allowed) {
            await this.recordDenied(actorId, patientId, budgetId, mode === 'view' ? 'budget_view_scope_denied' : 'budget_manage_scope_denied', operation);
            throw new AppError(
                mode === 'view'
                    ? 'Acesso negado. Você não possui permissão ou vínculo para visualizar este orçamento.'
                    : 'Acesso negado. Apenas o profissional responsável, o criador do orçamento ou um usuário com permissão mestre podem gerenciar este orçamento.',
                403,
            );
        }
        return { record, capabilities, permissions };
    }

    private async resolveUsersMetadata(ids: readonly (string | null | undefined)[]): Promise<{
        names: Map<string, string>;
        councils: Map<string, string | null>;
    }> {
        const uniqueIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
        const names = new Map<string, string>();
        const councils = new Map<string, string | null>();
        const entries = await Promise.all(
            uniqueIds.map(async (id) => {
                const user = await this.deps.usersRepository.findById(id);
                return [id, user] as const;
            }),
        );
        for (const [id, user] of entries) {
            if (user) {
                names.set(id, userName(user));
                councils.set(id, formatProfessionalCouncilLabel(user) ?? null);
            } else {
                councils.set(id, null);
            }
        }
        return { names, councils };
    }

    private async resolveUserNames(ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
        return (await this.resolveUsersMetadata(ids)).names;
    }

    private async signatureSummaryFor(patientId: string, contractId: string) {
        return (await this.deps.signatureSummaryProvider?.getLatestSummary(patientId, 'budget_contract', contractId)) ?? null;
    }

    private async resolveResponsibleCouncils(ids: readonly (string | null | undefined)[]): Promise<Map<string, string | null>> {
        return (await this.resolveUsersMetadata(ids)).councils;
    }

    private async mapDetail(record: PatientBudgetListRecord, patientId: string, capabilities: BudgetCapabilities, names?: Map<string, string>): Promise<PatientBudgetDetailView> {
        const contractRow = record.contract ? await this.deps.contractsRepository.findByBudgetId(patientId, record.budget.id) : null;
        const signature = contractRow ? await this.signatureSummaryFor(patientId, contractRow.id) : null;
        const signaturesMap = new Map<string, typeof signature>();
        if (contractRow) signaturesMap.set(contractRow.id, signature);
        const summary = await this.mapSummary(record, capabilities, names, undefined, signaturesMap);
        return {
            ...summary,
            items: record.items.map(mapItemView),
            contract: contractRow ? mapContractView(contractRow, signature) : null,
        };
    }

    private async mapSummary(
        record: PatientBudgetListRecord,
        capabilities: BudgetCapabilities,
        names?: Map<string, string>,
        councils?: Map<string, string | null>,
        signatures?: Map<string, DocumentSignatureSummaryDTO | null>,
    ): Promise<PatientBudgetSummaryView> {
        const budget = record.budget;
        const userNames = names ?? (await this.resolveUserNames([budget.approvedById, budget.rejectedById, budget.createdById]));
        const responsibleCouncils =
            councils ?? (await this.resolveResponsibleCouncils([budget.responsibleProfessionalId]));
        const signature = record.contract
            ? signatures !== undefined
                ? (signatures.get(record.contract.id) ?? null)
                : await this.signatureSummaryFor(budget.patientId, record.contract.id)
            : null;
        return {
            id: budget.id,
            patientId: budget.patientId,
            number: budget.number,
            description: budget.description,
            issueDate: budget.issueDate,
            dueDate: budget.dueDate,
            notes: budget.notes,
            status: budget.status,
            responsibleProfessional: {
                id: budget.responsibleProfessionalId,
                name: budget.responsibleProfessionalName,
                councilRegistration: budget.responsibleProfessionalId
                    ? (responsibleCouncils.get(budget.responsibleProfessionalId) ?? null)
                    : null,
            },
            subtotalCents: budget.subtotalCents,
            discountCents: budget.discountCents,
            totalCents: budget.totalCents,
            itemsCount: record.items.length,
            rejectionReason: budget.rejectionReason,
            rejectedAt: budget.rejectedAt,
            rejectedBy: budget.rejectedById
                ? {
                      id: budget.rejectedById,
                      name: userNames.get(budget.rejectedById) ?? null,
                  }
                : null,
            approvedAt: budget.approvedAt,
            approvedBy: budget.approvedById
                ? {
                      id: budget.approvedById,
                      name: userNames.get(budget.approvedById) ?? null,
                  }
                : null,
            sourceBudgetId: budget.sourceBudgetId,
            createdById: budget.createdById,
            createdByName: budget.createdById ? (userNames.get(budget.createdById) ?? null) : null,
            createdAt: budget.createdAt,
            updatedAt: budget.updatedAt,
            financialOrder: record.financialOrder,
            capabilities,
            odontogramId: budget.odontogramId ?? null,
            hasDentalItems: record.items.some((item) => isDentalServiceType(item.serviceType)),
            dentalFollowupCount: record.dentalFollowupCount,
            contract: record.contract
                ? {
                      id: record.contract.id,
                      generatedAt: record.contract.generatedAt,
                      signature,
                  }
                : null,
        };
    }

    private async resolveResponsibleProfessional(responsibleProfessionalId: string): Promise<{ id: string; name: string }> {
        const user = await this.deps.usersRepository.findById(responsibleProfessionalId);
        if (!user) throw new AppError('Profissional responsável não encontrado.', 400);
        return { id: user.id, name: userName(user) };
    }

    private async resolveItems(items: CreatePatientBudgetDTO['items']): Promise<ResolvedBudgetItem[]> {
        const resolved: ResolvedBudgetItem[] = [];
        for (let index = 0; index < items.length; index += 1) {
            const item = items[index];
            const service = await this.deps.clinicalServicesRepository.findById(item.serviceId);
            if (!service) {
                throw new AppError(`Serviço clínico do item ${index + 1} não encontrado.`, 400);
            }
            const professional = await this.deps.usersRepository.findById(item.professionalId);
            if (!professional) {
                throw new AppError(`Profissional realizante do item ${index + 1} não encontrado.`, 400);
            }
            const dental = service.serviceType === 'odontologia';
            const rawRegions = item.regions ?? [];
            let regions: BudgetDentalRegionJson[] = [];
            let totalPriceCents: number;

            if (dental) {
                if (rawRegions.length === 0) {
                    throw new AppError(`Selecione pelo menos um dente ou região no serviço odontológico "${service.name}".`, 400);
                }
                for (const region of rawRegions) {
                    if (!isValidDentalRegionCode(region.kind, region.code)) {
                        throw new AppError(`Dente ou região inválido no serviço "${service.name}".`, 400);
                    }
                }
                if (item.singleValueForRegions !== false) {
                    if (item.totalPriceCents === null || item.totalPriceCents === undefined) {
                        throw new AppError(`Informe o valor único do serviço odontológico "${service.name}".`, 400);
                    }
                    totalPriceCents = item.totalPriceCents;
                    regions = rawRegions.map((region) => ({ kind: region.kind, code: region.code, priceCents: null }));
                } else {
                    const missingPrice = rawRegions.find((region) => region.priceCents === null || region.priceCents === undefined);
                    if (missingPrice) {
                        throw new AppError(`Informe o valor de cada região do serviço odontológico "${service.name}".`, 400);
                    }
                    regions = rawRegions.map((region) => ({ kind: region.kind, code: region.code, priceCents: region.priceCents ?? 0 }));
                    totalPriceCents = regions.reduce((sum, region) => sum + (region.priceCents ?? 0), 0);
                }
            } else {
                if (rawRegions.length > 0) {
                    throw new AppError(`Dentes e regiões só podem ser vinculados a serviços odontológicos (item "${service.name}").`, 400);
                }
                if (item.totalPriceCents === null || item.totalPriceCents === undefined) {
                    throw new AppError(`Informe o valor do serviço "${service.name}".`, 400);
                }
                totalPriceCents = item.totalPriceCents;
            }

            resolved.push({
                serviceId: service.id,
                serviceName: service.name,
                category: service.category,
                serviceType: service.serviceType,
                professionalId: professional.id,
                professionalName: userName(professional),
                singleValueForRegions: item.singleValueForRegions !== false,
                totalPriceCents,
                regions,
                sortOrder: index,
            });
        }
        return resolved;
    }

    private toPersistenceItems(items: readonly ResolvedBudgetItem[]): BudgetItemPersistenceInput[] {
        return items.map((item) => ({
            sortOrder: item.sortOrder,
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            serviceType: item.serviceType,
            professionalId: item.professionalId,
            professionalName: item.professionalName,
            singleValueForRegions: item.singleValueForRegions,
            totalPriceCents: item.totalPriceCents,
            regions: item.regions,
        }));
    }

    private calculateTotals(items: readonly ResolvedBudgetItem[], discountCents: number) {
        const subtotalCents = items.reduce((sum, item) => sum + item.totalPriceCents, 0);
        if (discountCents > subtotalCents) {
            throw new AppError('O desconto não pode ser maior que o subtotal dos serviços.', 400);
        }
        return calculateBudgetTotals(subtotalCents, discountCents);
    }

    async list(patientId: string, actorId: string): Promise<PatientBudgetsListResponse> {
        assertActorId(actorId);
        await this.deps.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_budgets_list');
        await this.assertPatientExists(patientId);
        const permissions = await this.deps.userPermissionsProvider.getPermissions(actorId);
        if (
            !permissions.includes(PERMISSIONS.ALL) &&
            !permissions.includes(PERMISSIONS.BUDGETS_SHOW) &&
            !permissions.includes(PERMISSIONS.BUDGETS_MANAGE) &&
            !permissions.includes(PERMISSIONS.BUDGETS_MANAGE_ALL)
        ) {
            throw new AppError('Acesso negado. Você não possui permissão para visualizar orçamentos.', 403);
        }
        const scope = this.isMaster(permissions) ? ('all' as const) : ('scoped' as const);
        const records = await this.deps.budgetsRepository.findManyByPatient(patientId, scope === 'all' ? { scope: 'all' } : { scope: 'scoped', actorId });
        const userIds = records.flatMap((record) => [
            record.budget.approvedById,
            record.budget.rejectedById,
            record.budget.createdById,
            record.budget.responsibleProfessionalId,
        ]);
        const { names, councils } = await this.resolveUsersMetadata(userIds);
        const visible: { record: PatientBudgetListRecord; capabilities: BudgetCapabilities }[] = [];
        for (const record of records) {
            const realizanteIds = record.items.map((item) => item.professionalId).filter((id): id is string => Boolean(id));
            const capabilities = resolveBudgetCapabilities(
                {
                    createdById: record.budget.createdById,
                    responsibleProfessionalId: record.budget.responsibleProfessionalId,
                    realizanteProfessionalIds: realizanteIds,
                },
                actorId,
                permissions,
            );
            if (capabilities.canView) {
                visible.push({ record, capabilities });
            }
        }
        const contractIds = visible.map(({ record }) => record.contract?.id).filter((id): id is string => Boolean(id));
        const signatures =
            (await this.deps.signatureSummaryProvider?.getLatestSummaries(patientId, 'budget_contract', contractIds)) ??
            new Map<string, DocumentSignatureSummaryDTO | null>();
        const budgets = await Promise.all(
            visible.map(({ record, capabilities }) => this.mapSummary(record, capabilities, names, councils, signatures)),
        );
        return { budgets };
    }

    async show(patientId: string, budgetId: string, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record, capabilities } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'view', 'patient_budget_show');
        await this.assertPatientExists(patientId);
        const budget = await this.mapDetail(record, patientId, capabilities);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.PATIENT_BUDGET_VIEWED,
            entityType: 'patient_budget',
            entityId: budgetId,
            subjectId: patientId,
            metadata: { status: budget.status },
        });
        return { budget };
    }

    private async assertCanCreateBudget(actorId: string): Promise<readonly string[]> {
        const permissions = await this.deps.userPermissionsProvider.getPermissions(actorId);
        if (!this.isMaster(permissions) && !permissions.includes(PERMISSIONS.BUDGETS_MANAGE)) {
            throw new AppError('Acesso negado. Você não possui permissão para criar orçamentos.', 403);
        }
        return permissions;
    }

    async create(patientId: string, dto: CreatePatientBudgetDTO, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        await this.deps.patientAccessPolicy?.assertCanAccessPatient(actorId, patientId, 'patient_budget_create');
        await this.assertPatientExists(patientId);
        await this.assertCanCreateBudget(actorId);
        const responsible = await this.resolveResponsibleProfessional(dto.responsibleProfessionalId);
        const resolvedItems = await this.resolveItems(dto.items);
        const totals = this.calculateTotals(resolvedItems, dto.discountCents ?? 0);
        const now = this.now();

        const created = await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.lockPatientForNumbering(patientId, tx);
            if (!locked) throw new AppError('Paciente não encontrado.', 404);
            const number = await this.deps.budgetsRepository.nextNumber(patientId, tx);
            const record = await this.deps.budgetsRepository.create(
                {
                    patientId,
                    number,
                    description: dto.description,
                    issueDate: dto.issueDate,
                    dueDate: dto.dueDate ?? null,
                    notes: dto.notes ?? null,
                    responsibleProfessionalId: responsible.id,
                    responsibleProfessionalName: responsible.name,
                    subtotalCents: totals.subtotalCents,
                    discountCents: totals.discountCents,
                    totalCents: totals.totalCents,
                    sourceBudgetId: null,
                    createdById: actorId,
                },
                this.toPersistenceItems(resolvedItems),
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_CREATED,
                    entityType: 'patient_budget',
                    entityId: record.budget.id,
                    subjectId: patientId,
                    metadata: { number, totalCents: totals.totalCents, itemsCount: resolvedItems.length },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_CREATED,
                    title: 'Orçamento criado',
                    summary: `Orçamento #${number} — ${record.budget.description} • ${formatBrl(record.budget.totalCents)}`,
                    entityType: 'patient_budget',
                    entityId: record.budget.id,
                    occurredAt: now,
                },
                tx,
            );
            return record;
        });
        return { budget: await this.mapDetail(created, patientId, { canView: true, canManage: true }) };
    }

    async update(patientId: string, budgetId: string, dto: UpdatePatientBudgetDTO, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record, capabilities } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_update');
        await this.assertPatientExists(patientId);
        if (record.budget.status !== 'pending') {
            throw new AppError('Este orçamento está bloqueado e não pode ser editado. Somente orçamentos em aberto são editáveis.', 409, 'BUDGET_LOCKED');
        }
        if (dto.expectedUpdatedAt && record.budget.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
            throw new AppError('Este orçamento foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONFLICT');
        }
        const responsible = await this.resolveResponsibleProfessional(dto.responsibleProfessionalId);
        const resolvedItems = await this.resolveItems(dto.items);
        const totals = this.calculateTotals(resolvedItems, dto.discountCents ?? 0);
        const now = this.now();

        const updated = await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
            if (locked.status !== 'pending') {
                throw new AppError('Este orçamento está bloqueado e não pode ser editado.', 409, 'BUDGET_LOCKED');
            }
            if (dto.expectedUpdatedAt && locked.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
                throw new AppError('Este orçamento foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONFLICT');
            }
            const saved = await this.deps.budgetsRepository.replace(
                budgetId,
                {
                    description: dto.description,
                    issueDate: dto.issueDate,
                    dueDate: dto.dueDate ?? null,
                    notes: dto.notes ?? null,
                    responsibleProfessionalId: responsible.id,
                    responsibleProfessionalName: responsible.name,
                    subtotalCents: totals.subtotalCents,
                    discountCents: totals.discountCents,
                    totalCents: totals.totalCents,
                    updatedById: actorId,
                },
                this.toPersistenceItems(resolvedItems),
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_UPDATED,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    subjectId: patientId,
                    metadata: { totalCents: totals.totalCents, itemsCount: resolvedItems.length },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_UPDATED,
                    title: 'Orçamento atualizado',
                    summary: `Orçamento #${saved.budget.number} — ${saved.budget.description} • ${formatBrl(saved.budget.totalCents)}`,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    occurredAt: now,
                },
                tx,
            );
            return saved;
        });

        return { budget: await this.mapDetail(updated, patientId, capabilities) };
    }

    private async approveBudgetInTransaction(
        tx: TransactionClient,
        input: {
            patient: Patient;
            patientId: string;
            budgetId: string;
            actorId: string;
            now: Date;
            permissions: readonly string[];
        },
    ): Promise<{ financialOrderId: string }> {
        const { patient, patientId, budgetId, actorId, now, permissions } = input;
        const gateway = this.deps.financialOrderGateway;
        if (!gateway) {
            throw new AppError('Integração financeira do orçamento não configurada.', 500, 'BUDGET_FINANCIAL_GATEWAY_UNAVAILABLE');
        }
        const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
        if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
        if (locked.status !== 'pending') {
            throw new AppError('Este orçamento já foi aprovado ou reprovado por outro usuário. Recarregue os dados.', 409, 'BUDGET_INVALID_STATUS');
        }
        const fresh = await this.deps.budgetsRepository.findById(patientId, budgetId, tx);
        if (!fresh) throw new AppError('Orçamento não encontrado.', 404);
        if (fresh.budget.discountCents > 0 && !permissions.includes(PERMISSIONS.ALL) && !permissions.includes(PERMISSIONS.FINANCIAL_DISCOUNT)) {
            throw new AppError('Você não possui permissão para aprovar orçamento com desconto.', 403, 'FINANCIAL_DISCOUNT_FORBIDDEN');
        }
        const fallbackProfessionalId = fresh.budget.responsibleProfessionalId;
        const orderItems = fresh.items.map((item) => {
            const professionalId = item.professionalId ?? fallbackProfessionalId;
            if (!professionalId) {
                throw new AppError(`O serviço "${item.serviceName}" não possui profissional realizante válido para gerar o lançamento financeiro.`, 409);
            }
            return {
                serviceId: item.serviceId,
                serviceName: item.serviceName,
                category: item.category,
                professionalId,
                unitPriceCents: item.totalPriceCents,
            };
        });
        const createdOrder = await gateway.createFromBudget(tx, {
            budgetId,
            patientId,
            patientName: patient.socialName?.trim() || patient.fullName,
            billingType: patient.coverageType === 'convenio' ? 'insurance' : 'private',
            notes: `Orçamento #${fresh.budget.number} — ${fresh.budget.description}`.slice(0, 500),
            occurredAt: now,
            actorId,
            discountCents: fresh.budget.discountCents,
            items: orderItems,
        });
        await this.deps.budgetsRepository.updateStatus(
            budgetId,
            {
                status: 'approved',
                approvedAt: now,
                approvedById: actorId,
                rejectionReason: null,
                rejectedAt: null,
                rejectedById: null,
                updatedById: actorId,
            },
            tx,
        );
        await this.auditLogger.record(
            {
                actorId,
                action: AUDIT_ACTIONS.PATIENT_BUDGET_APPROVED,
                entityType: 'patient_budget',
                entityId: budgetId,
                subjectId: patientId,
                metadata: { totalCents: fresh.budget.totalCents, financialOrderId: createdOrder.id },
            },
            tx,
        );
        await this.timelineRecorder.record(
            {
                patientId,
                actorId,
                category: 'financial',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_APPROVED,
                title: 'Orçamento aprovado',
                summary: `Orçamento #${fresh.budget.number} — ${fresh.budget.description} • Total ${formatBrl(fresh.budget.totalCents)}. Lançamento financeiro criado.`,
                entityType: 'patient_budget',
                entityId: budgetId,
                metadata: { financialOrderId: createdOrder.id },
                occurredAt: now,
            },
            tx,
        );
        return { financialOrderId: createdOrder.id };
    }

    private buildDentalFollowupItems(record: PatientBudgetListRecord): BudgetDentalFollowupItemInput[] {
        const fallbackProfessionalId = record.budget.responsibleProfessionalId;
        return record.items
            .filter((item) => isDentalServiceType(item.serviceType))
            .map((item) => {
                if (!item.serviceId) {
                    throw new AppError(
                        `O serviço odontológico "${item.serviceName}" não possui vínculo com o catálogo de serviços.`,
                        400,
                        'BUDGET_DENTAL_SERVICE_UNAVAILABLE',
                    );
                }
                const professionalId = item.professionalId ?? fallbackProfessionalId;
                if (!professionalId) {
                    throw new AppError(
                        `O serviço "${item.serviceName}" não possui profissional realizante válido para o FollowUp Odontológico.`,
                        400,
                        'BUDGET_DENTAL_PROFESSIONAL_UNAVAILABLE',
                    );
                }
                const toothCodes = item.regions.filter((region) => region.kind === 'tooth').map((region) => region.code);
                const regions = item.regions
                    .filter((region) => region.kind === 'region')
                    .map((region) => DENTAL_REGION_LABELS[region.code as DentalRegionCode] ?? region.code);
                return {
                    budgetItemId: item.id,
                    serviceId: item.serviceId,
                    serviceName: item.serviceName,
                    professionalId,
                    professionalName: item.professionalName,
                    toothCodes,
                    regions,
                };
            });
    }

    async approve(patientId: string, budgetId: string, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record, permissions } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_approve');
        const patient = await this.assertPatientExists(patientId);
        if (record.budget.status !== 'pending') {
            throw new AppError('Apenas orçamentos em aberto podem ser aprovados.', 409, 'BUDGET_INVALID_STATUS');
        }
        if (record.budget.discountCents > 0 && !permissions.includes(PERMISSIONS.ALL) && !permissions.includes(PERMISSIONS.FINANCIAL_DISCOUNT)) {
            throw new AppError('Você não possui permissão para aprovar orçamento com desconto.', 403, 'FINANCIAL_DISCOUNT_FORBIDDEN');
        }
        if (!this.deps.financialOrderGateway) {
            throw new AppError('Integração financeira do orçamento não configurada.', 500, 'BUDGET_FINANCIAL_GATEWAY_UNAVAILABLE');
        }
        const now = this.now();

        await this.deps.budgetsRepository.transaction(async (tx) => {
            await this.approveBudgetInTransaction(tx, { patient, patientId, budgetId, actorId, now, permissions });
        });

        return this.show(patientId, budgetId, actorId);
    }

    async sendToDentalFollowup(
        patientId: string,
        budgetId: string,
        actorId: string,
    ): Promise<{ budget: PatientBudgetDetailView; createdCount: number; existingCount: number; approvedNow: boolean }> {
        assertActorId(actorId);
        const { record, capabilities, permissions } = await this.loadVisibleBudget(
            patientId,
            budgetId,
            actorId,
            'manage',
            'patient_budget_send_dental_followup',
        );
        const patient = await this.assertPatientExists(patientId);
        const dentalGateway = this.deps.dentalFollowupGateway;
        if (!dentalGateway) {
            throw new AppError('Integração com o FollowUp Odontológico não configurada.', 500, 'DENTAL_FOLLOWUP_GATEWAY_UNAVAILABLE');
        }
        if (record.budget.status === 'rejected') {
            throw new AppError('Orçamentos reprovados não podem ser enviados ao FollowUp Odontológico.', 409, 'BUDGET_INVALID_STATUS');
        }
        if (record.budget.status === 'pending' && record.budget.discountCents > 0 && !permissions.includes(PERMISSIONS.ALL) && !permissions.includes(PERMISSIONS.FINANCIAL_DISCOUNT)) {
            throw new AppError('Você não possui permissão para aprovar orçamento com desconto.', 403, 'FINANCIAL_DISCOUNT_FORBIDDEN');
        }
        if (this.buildDentalFollowupItems(record).length === 0) {
            throw new AppError('Este orçamento não possui serviços de odontologia.', 400, 'BUDGET_WITHOUT_DENTAL_ITEMS');
        }
        const now = this.now();

        const result = await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
            if (locked.status === 'rejected') {
                throw new AppError('Orçamentos reprovados não podem ser enviados ao FollowUp Odontológico.', 409, 'BUDGET_INVALID_STATUS');
            }

            let approvedNow = false;
            let financialOrderId: string | null;
            if (locked.status === 'pending') {
                const approved = await this.approveBudgetInTransaction(tx, { patient, patientId, budgetId, actorId, now, permissions });
                approvedNow = true;
                financialOrderId = approved.financialOrderId;
            } else if (locked.status === 'approved') {
                const freshApproved = await this.deps.budgetsRepository.findById(patientId, budgetId, tx);
                if (!freshApproved) throw new AppError('Orçamento não encontrado.', 404);
                financialOrderId = freshApproved.financialOrder?.id ?? null;
            } else {
                throw new AppError('Este orçamento já foi aprovado ou reprovado por outro usuário. Recarregue os dados.', 409, 'BUDGET_INVALID_STATUS');
            }

            const fresh = await this.deps.budgetsRepository.findById(patientId, budgetId, tx);
            if (!fresh) throw new AppError('Orçamento não encontrado.', 404);
            const dentalItems = this.buildDentalFollowupItems(fresh);
            if (dentalItems.length === 0) {
                throw new AppError('Este orçamento não possui serviços de odontologia.', 400, 'BUDGET_WITHOUT_DENTAL_ITEMS');
            }
            const followupResult = await dentalGateway.createFromBudget(tx, {
                patientId,
                patientName: patient.socialName?.trim() || patient.fullName,
                budgetId,
                budgetNumber: fresh.budget.number,
                budgetDescription: fresh.budget.description,
                financialOrderId,
                actorId,
                items: dentalItems,
            });
            const updatedRecord = await this.deps.budgetsRepository.findById(patientId, budgetId, tx);
            if (!updatedRecord) throw new AppError('Orçamento não encontrado.', 404);

            return {
                approvedNow,
                createdCount: followupResult.createdCount,
                existingCount: followupResult.existingCount,
                record: updatedRecord,
            };
        });

        return {
            budget: await this.mapDetail(result.record, patientId, capabilities),
            createdCount: result.createdCount,
            existingCount: result.existingCount,
            approvedNow: result.approvedNow,
        };
    }

    async reject(patientId: string, budgetId: string, dto: RejectPatientBudgetDTO, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record, capabilities } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_reject');
        await this.assertPatientExists(patientId);
        if (record.budget.status !== 'pending') {
            throw new AppError('Apenas orçamentos em aberto podem ser reprovados.', 409, 'BUDGET_INVALID_STATUS');
        }
        const now = this.now();
        await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
            if (locked.status !== 'pending') {
                throw new AppError('Este orçamento já foi aprovado ou reprovado por outro usuário. Recarregue os dados.', 409, 'BUDGET_INVALID_STATUS');
            }
            await this.deps.budgetsRepository.updateStatus(
                budgetId,
                {
                    status: 'rejected',
                    rejectionReason: dto.reason ?? null,
                    rejectedAt: now,
                    rejectedById: actorId,
                    approvedAt: null,
                    approvedById: null,
                    updatedById: actorId,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_REJECTED,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    subjectId: patientId,
                    metadata: { reason: dto.reason ?? null },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_REJECTED,
                    title: 'Orçamento reprovado',
                    summary: `Orçamento #${record.budget.number} — ${record.budget.description}${dto.reason ? ` • Motivo: ${dto.reason}` : ''}`,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    occurredAt: now,
                },
                tx,
            );
        });
        const fresh = await this.deps.budgetsRepository.findById(patientId, budgetId);
        if (!fresh) throw new AppError('Orçamento não encontrado.', 404);
        return { budget: await this.mapDetail(fresh, patientId, capabilities) };
    }

    async restore(patientId: string, budgetId: string, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record, capabilities } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_restore');
        await this.assertPatientExists(patientId);
        if (record.budget.status !== 'rejected') {
            throw new AppError('Apenas orçamentos reprovados podem ser restaurados.', 409, 'BUDGET_INVALID_STATUS');
        }
        const now = this.now();
        await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
            if (locked.status !== 'rejected') {
                throw new AppError('Este orçamento não está mais reprovado. Recarregue os dados.', 409, 'BUDGET_INVALID_STATUS');
            }
            await this.deps.budgetsRepository.updateStatus(
                budgetId,
                {
                    status: 'pending',
                    rejectionReason: null,
                    rejectedAt: null,
                    rejectedById: null,
                    approvedAt: null,
                    approvedById: null,
                    updatedById: actorId,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_RESTORED,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    subjectId: patientId,
                    metadata: { number: record.budget.number },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_RESTORED,
                    title: 'Orçamento restaurado',
                    summary: `Orçamento #${record.budget.number} — ${record.budget.description} voltou para em aberto.`,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    occurredAt: now,
                },
                tx,
            );
        });
        const fresh = await this.deps.budgetsRepository.findById(patientId, budgetId);
        if (!fresh) throw new AppError('Orçamento não encontrado.', 404);
        return { budget: await this.mapDetail(fresh, patientId, capabilities) };
    }

    async duplicate(patientId: string, budgetId: string, actorId: string): Promise<PatientBudgetResponse> {
        assertActorId(actorId);
        const { record } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_duplicate');
        await this.assertPatientExists(patientId);
        const now = this.now();
        const today = currentDateInSaoPaulo(now);
        const description = `Duplicata de: ${record.budget.description}`.slice(0, 200);
        const copiedItems: BudgetItemPersistenceInput[] = record.items.map((item, index) => ({
            sortOrder: index,
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            serviceType: item.serviceType,
            professionalId: item.professionalId,
            professionalName: item.professionalName,
            singleValueForRegions: item.singleValueForRegions,
            totalPriceCents: item.totalPriceCents,
            regions: item.regions ?? [],
        }));
        const dueDate = record.budget.dueDate && record.budget.dueDate >= today ? record.budget.dueDate : null;

        const created = await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.lockPatientForNumbering(patientId, tx);
            if (!locked) throw new AppError('Paciente não encontrado.', 404);
            const number = await this.deps.budgetsRepository.nextNumber(patientId, tx);
            const saved = await this.deps.budgetsRepository.create(
                {
                    patientId,
                    number,
                    description,
                    issueDate: today,
                    dueDate,
                    notes: record.budget.notes,
                    responsibleProfessionalId: record.budget.responsibleProfessionalId,
                    responsibleProfessionalName: record.budget.responsibleProfessionalName,
                    subtotalCents: record.budget.subtotalCents,
                    discountCents: record.budget.discountCents,
                    totalCents: record.budget.totalCents,
                    sourceBudgetId: record.budget.id,
                    createdById: actorId,
                },
                copiedItems,
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_DUPLICATED,
                    entityType: 'patient_budget',
                    entityId: saved.budget.id,
                    subjectId: patientId,
                    metadata: { sourceBudgetId: record.budget.id, number },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_DUPLICATED,
                    title: 'Orçamento duplicado',
                    summary: `Orçamento #${number} criado a partir do orçamento #${record.budget.number}.`,
                    entityType: 'patient_budget',
                    entityId: saved.budget.id,
                    metadata: { sourceBudgetId: record.budget.id },
                    occurredAt: now,
                },
                tx,
            );
            return saved;
        });
        return { budget: await this.mapDetail(created, patientId, { canView: true, canManage: true }) };
    }

    async delete(patientId: string, budgetId: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const { record, permissions } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_delete');
        await this.assertPatientExists(patientId);
        const canDeleteSigned = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.MEDICAL_RECORDS_DELETE_SIGNED);
        const canForceDeleteFinancial = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.FINANCIAL_DELETE);
        const gateway = this.deps.financialOrderGateway;
        const releases: UploadStorageRef[] = [];
        const signatureReleases: UploadStorageRef[] = [];
        let autentiqueDocumentIdToDelete: string | null = null;
        let deletedOdontogramId: string | null = null;

        await this.deps.budgetsRepository.transaction(async (tx) => {
            const locked = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!locked || locked.patientId !== patientId) throw new AppError('Orçamento não encontrado.', 404);
            const linkedOdontogramId = locked.odontogramId ?? record.budget.odontogramId ?? null;
            const contract = await this.deps.contractsRepository.findByBudgetId(patientId, budgetId);
            if (contract) {
                if (this.deps.signatureDeleteGuard) {
                    const deleteCheck = await this.deps.signatureDeleteGuard.assertCanDeleteTarget(
                        patientId,
                        'budget_contract',
                        contract.id,
                        {
                            allowSigned: canDeleteSigned,
                            actorId,
                        },
                        tx,
                    );
                    autentiqueDocumentIdToDelete =
                        deleteCheck && 'autentiqueDocumentIdToDelete' in deleteCheck
                            ? deleteCheck.autentiqueDocumentIdToDelete
                            : null;
                    const refs = await this.deps.signatureDeleteGuard.releaseUploadsForDeletedTarget(patientId, 'budget_contract', contract.id, tx);
                    signatureReleases.push(...refs);
                }
                if (contract.pdfUploadId && this.deps.uploadsService) {
                    const released = await this.deps.uploadsService.releaseUpload(
                        {
                            uploadId: contract.pdfUploadId,
                            expectedOwnerEntityType: 'patient',
                            expectedOwnerEntityId: patientId,
                        },
                        tx,
                    );
                    if (released) releases.push(released);
                }
            }
            if (gateway) {
                await gateway.deleteForBudgetInTransaction(tx, budgetId, actorId, {
                    force: canForceDeleteFinancial,
                });
            } else if (record.financialOrder) {
                throw new AppError('Integração financeira do orçamento não configurada.', 500, 'BUDGET_FINANCIAL_GATEWAY_UNAVAILABLE');
            }
            if (linkedOdontogramId) {
                if (!this.deps.odontogramRepository) {
                    throw new AppError(
                        'Serviço de odontograma não configurado para excluir o odontograma vinculado.',
                        500,
                        'BUDGET_ODONTOGRAM_UNAVAILABLE',
                    );
                }
                const deleted = await this.deps.odontogramRepository.delete(linkedOdontogramId, patientId, tx);
                if (deleted) {
                    deletedOdontogramId = linkedOdontogramId;
                }
            }
            await this.deps.budgetsRepository.delete(budgetId, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_DELETED,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    subjectId: patientId,
                    metadata: {
                        number: record.budget.number,
                        status: record.budget.status,
                        hadContract: Boolean(contract),
                        hadOdontogram: Boolean(linkedOdontogramId),
                    },
                },
                tx,
            );
            await this.timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_DELETED,
                    title: 'Orçamento excluído',
                    summary: `Orçamento #${record.budget.number} — ${record.budget.description} foi excluído.`,
                    entityType: 'patient_budget',
                    entityId: budgetId,
                    occurredAt: this.now(),
                },
                tx,
            );
            if (deletedOdontogramId) {
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.PATIENT_ODONTOGRAM_DELETED,
                        entityType: 'patient_odontogram',
                        entityId: deletedOdontogramId,
                        subjectId: patientId,
                        metadata: { budgetId, cascadeFromBudget: true },
                    },
                    tx,
                );
                await this.timelineRecorder.record(
                    {
                        patientId,
                        actorId,
                        category: 'clinical',
                        visibility: 'clinical',
                        action: PATIENT_TIMELINE_ACTIONS.PATIENT_ODONTOGRAM_DELETED,
                        title: 'Odontograma excluído',
                        summary: `Odontograma vinculado ao orçamento #${record.budget.number} foi removido.`,
                        entityType: 'patient_odontogram',
                        entityId: deletedOdontogramId,
                        metadata: { budgetId, cascadeFromBudget: true },
                        occurredAt: this.now(),
                    },
                    tx,
                );
            }
        });

        if (this.deps.uploadsService) {
            for (const ref of releases) {
                await this.deps.uploadsService.deleteObjectAfterCommit(ref);
            }
        }
        if (this.deps.signatureDeleteGuard) {
            await this.deps.signatureDeleteGuard.deleteExternalDocumentBestEffort?.(autentiqueDocumentIdToDelete);
            if (signatureReleases.length > 0) {
                await this.deps.signatureDeleteGuard.deleteReleasedUploads(signatureReleases);
            }
        }
    }

    async getContract(patientId: string, budgetId: string, actorId: string): Promise<{ contract: PatientBudgetContractView | null }> {
        assertActorId(actorId);
        await this.loadVisibleBudget(patientId, budgetId, actorId, 'view', 'patient_budget_contract_show');
        await this.assertPatientExists(patientId);
        const contract = await this.deps.contractsRepository.findByBudgetId(patientId, budgetId);
        if (!contract) return { contract: null };
        const signature = await this.signatureSummaryFor(patientId, contract.id);
        return { contract: mapContractView(contract, signature) };
    }

    async saveContract(patientId: string, budgetId: string, dto: SavePatientBudgetContractDTO, actorId: string): Promise<{ contract: PatientBudgetContractView }> {
        assertActorId(actorId);
        const { record } = await this.loadVisibleBudget(patientId, budgetId, actorId, 'manage', 'patient_budget_contract_save');
        await this.assertPatientExists(patientId);
        if (record.budget.status !== 'approved') {
            throw new AppError('O contrato só pode ser gerado para orçamentos aprovados.', 409, 'BUDGET_NOT_APPROVED');
        }
        const uploadsService = this.deps.uploadsService;
        if (!uploadsService) {
            throw new AppError('Serviço de uploads não configurado para gerar o PDF do contrato.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
        }
        const existing = await this.deps.contractsRepository.findByBudgetId(patientId, budgetId);
        if (existing) {
            if (dto.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
                throw new AppError('Este contrato foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONTRACT_CONFLICT');
            }
            await this.deps.signatureDeleteGuard?.assertCanUpdateTarget?.(patientId, 'budget_contract', existing.id);
        }
        const plainText = collectRichTextPlainText(dto.content);
        if (!plainText) {
            throw new AppError('Informe o conteúdo do contrato antes de gerar o PDF.', 400);
        }
        const now = this.now();
        const snapshot = this.buildContractSnapshot(dto.snapshot, record.budget, record.items, now);
        const fileName = `contrato-orcamento-${record.budget.number}.pdf`;
        const pdfBuffer = await renderBudgetContractPdf({
            title: dto.title,
            content: dto.content,
            snapshot,
            signatures: buildDefaultContractSignatures(snapshot, dto.allowPatientSignature, dto.allowProfessionalSignature),
        });
        const newUpload = await uploadsService.storeGeneratedFile({
            purpose: 'budget_contract_file',
            patientId,
            actorId,
            originalFilename: fileName,
            mimeType: 'application/pdf',
            buffer: pdfBuffer,
        });
        let oldReleased: UploadStorageRef | null = null;
        let replacedExisting = Boolean(existing);
        let hadOldUpload = false;
        let contractRow: PatientBudgetContractRow;
        try {
            contractRow = await this.deps.budgetsRepository.transaction(async (tx) => {
                const lockedBudget = await this.deps.budgetsRepository.findRowByIdForUpdate(budgetId, tx);
                if (!lockedBudget || lockedBudget.patientId !== patientId) {
                    throw new AppError('Orçamento não encontrado.', 404);
                }
                if (lockedBudget.status !== 'approved') {
                    throw new AppError('O contrato só pode ser gerado para orçamentos aprovados.', 409, 'BUDGET_NOT_APPROVED');
                }
                const lockedContract = await this.deps.contractsRepository.findByBudgetId(patientId, budgetId, tx);
                replacedExisting = Boolean(lockedContract);
                if (lockedContract) {
                    if (dto.expectedUpdatedAt && lockedContract.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
                        throw new AppError('Este contrato foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONTRACT_CONFLICT');
                    }
                    await this.deps.signatureDeleteGuard?.assertCanUpdateTarget?.(patientId, 'budget_contract', lockedContract.id, tx);
                }
                const liveOldUploadId = lockedContract?.pdfUploadId ?? null;
                hadOldUpload = Boolean(liveOldUploadId);
                const saved = await this.deps.contractsRepository.upsert(
                    {
                        budgetId,
                        patientId,
                        title: dto.title,
                        content: dto.content,
                        snapshot,
                        allowPatientSignature: dto.allowPatientSignature,
                        allowProfessionalSignature: dto.allowProfessionalSignature,
                        pdfUploadId: newUpload.id,
                        generatedById: actorId,
                    },
                    tx,
                );
                if (liveOldUploadId && liveOldUploadId !== newUpload.id) {
                    oldReleased = await uploadsService.releaseUpload(
                        {
                            uploadId: liveOldUploadId,
                            expectedOwnerEntityType: 'patient',
                            expectedOwnerEntityId: patientId,
                        },
                        tx,
                    );
                }
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.PATIENT_BUDGET_CONTRACT_SAVED,
                        entityType: 'patient_budget_contract',
                        entityId: saved.id,
                        subjectId: patientId,
                        metadata: {
                            budgetId,
                            replaced: replacedExisting,
                            allowPatientSignature: dto.allowPatientSignature,
                            allowProfessionalSignature: dto.allowProfessionalSignature,
                        },
                    },
                    tx,
                );
                await this.timelineRecorder.record(
                    {
                        patientId,
                        actorId,
                        category: 'document',
                        visibility: 'clinical',
                        action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_CONTRACT_SAVED,
                        title: replacedExisting ? 'Contrato atualizado' : 'Contrato gerado',
                        summary: `${saved.title} — orçamento #${record.budget.number}${hadOldUpload ? ' (PDF regenerado)' : ''}.`,
                        entityType: 'patient_budget_contract',
                        entityId: saved.id,
                        metadata: { budgetId, generatedAt: saved.generatedAt.toISOString() },
                        occurredAt: now,
                    },
                    tx,
                );
                return saved;
            });
        } catch (error) {
            const released = await uploadsService.releaseUpload({
                uploadId: newUpload.id,
                expectedOwnerEntityType: 'patient',
                expectedOwnerEntityId: patientId,
            });
            if (released) {
                await uploadsService.deleteObjectAfterCommit(released);
            }
            throw error;
        }
        if (oldReleased) {
            await uploadsService.deleteObjectAfterCommit(oldReleased);
        }
        const signature = await this.signatureSummaryFor(patientId, contractRow.id);
        return { contract: mapContractView(contractRow, signature) };
    }

    private buildContractSnapshot(
        editable: BudgetContractEditableInput,
        budget: PatientBudgetListRecord['budget'],
        items: PatientBudgetListRecord['items'],
        generatedAt: Date,
    ): BudgetContractSnapshotJson {
        const birthDate = editable.patient.birthDate.trim();
        const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? calculateAgeFromIsoDate(birthDate, generatedAt) : null;
        return {
            patient: {
                name: editable.patient.name.trim(),
                cpf: editable.patient.cpf.trim(),
                rg: editable.patient.rg.trim(),
                birthDate,
                age,
                email: editable.patient.email.trim(),
                phone: editable.patient.phone.trim(),
                address: editable.patient.address.trim(),
            },
            guardian: {
                name: editable.guardian.name.trim(),
                cpf: editable.guardian.cpf.trim(),
                phone: editable.guardian.phone.trim(),
            },
            professional: {
                name: editable.professional.name.trim(),
                cpf: editable.professional.cpf.trim(),
                councilRegistration: editable.professional.councilRegistration.trim(),
            },
            clinic: {
                name: editable.clinic.name.trim(),
                cnpj: editable.clinic.cnpj.trim(),
                phone: editable.clinic.phone.trim(),
                address: editable.clinic.address.trim(),
            },
            budget: buildBudgetSnapshotBlock(budget, items, generatedAt),
        };
    }

}
