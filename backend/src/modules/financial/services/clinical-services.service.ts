import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IClinicalServicesRepository } from '../repositories/clinical-services.repository';
import type {
    ClinicalServiceView,
    ClinicalServicesListFilters,
    ClinicalServicesListResult,
    CreateClinicalServiceInput,
    UpdateClinicalServiceInput,
} from '../types/financial-settings.types';

const FULL_CATALOG_PERMISSIONS: readonly string[] = [
    PERMISSIONS.ALL,
    PERMISSIONS.SERVICES_SHOW,
    PERMISSIONS.SERVICES_SHOW_ALL,
    PERMISSIONS.SERVICES_MANAGE,
    PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
    PERMISSIONS.FINANCIAL_SHOW_ALL,
];

const UNSCOPED_SELECTION_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.SERVICES_SHOW_ALL];

function dedupeIds(ids: readonly string[]): string[] {
    return [...new Set(ids)];
}

export class ClinicalServicesService {
    constructor(
        private readonly clinicalServicesRepository: IClinicalServicesRepository,
        private readonly departmentsRepository: IDepartmentsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(filters: ClinicalServicesListFilters, actorId: string): Promise<ClinicalServicesListResult> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canSeeInactive = FULL_CATALOG_PERMISSIONS.some((perm) => actorPermissions.includes(perm));

        const effectiveFilters: ClinicalServicesListFilters = canSeeInactive ? filters : { ...filters, isActive: true };
        return this.findManyResult(effectiveFilters);
    }

    async listForSelection(filters: ClinicalServicesListFilters, actorId: string): Promise<ClinicalServicesListResult> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canSeeAllServices = UNSCOPED_SELECTION_PERMISSIONS.some((perm) => actorPermissions.includes(perm));
        const hasScopeContext = Boolean(filters.forProfessionalId || filters.forDepartmentId);

        const effectiveFilters: ClinicalServicesListFilters = canSeeAllServices
            ? {
                  ...filters,
                  isActive: true,
                  departmentId: undefined,
                  professionalId: undefined,
                  forProfessionalId: undefined,
                  forDepartmentId: undefined,
                  onlyUnlinked: false,
              }
            : {
                  ...filters,
                  isActive: true,
                  departmentId: undefined,
                  professionalId: undefined,
                  onlyUnlinked: !hasScopeContext,
              };

        return this.findManyResult(effectiveFilters);
    }

    private async findManyResult(filters: ClinicalServicesListFilters): Promise<ClinicalServicesListResult> {
        const { services, total } = await this.clinicalServicesRepository.findMany(filters);
        const totalPages = Math.ceil(total / filters.limit) || 1;

        return {
            services,
            meta: {
                page: filters.page,
                limit: filters.limit,
                total,
                totalPages,
            },
        };
    }

    async listDepartments(): Promise<{ id: string; name: string }[]> {
        return this.departmentsRepository.listSummary(200);
    }

    async create(input: CreateClinicalServiceInput, actorId: string): Promise<ClinicalServiceView> {
        assertActorId(actorId);

        const sanitizedName = capitalizeWords(input.name);
        if (sanitizedName.length < 2) {
            throw new AppError('O nome do serviço deve ter no mínimo 2 caracteres.', 400);
        }

        const existingByName = await this.clinicalServicesRepository.findByName(sanitizedName);
        if (existingByName) {
            throw new AppError('Já existe um serviço cadastrado com esse nome.', 409);
        }

        const departmentIds = dedupeIds(input.departmentIds !== undefined ? input.departmentIds : input.departmentId ? [input.departmentId] : []);
        const professionalIds = dedupeIds(input.professionalIds ?? []);

        if (departmentIds.length > 0) {
            const deptsOk = await this.clinicalServicesRepository.departmentsExist(departmentIds);
            if (!deptsOk) {
                throw new AppError('Um ou mais departamentos informados não foram encontrados.', 400);
            }
        }

        if (professionalIds.length > 0) {
            const profsOk = await this.clinicalServicesRepository.professionalsExist(professionalIds);
            if (!profsOk) {
                throw new AppError('Um ou mais profissionais informados não foram encontrados.', 400);
            }
        }

        const { departmentId: _legacyDeptId, ...restInput } = input;

        return this.clinicalServicesRepository.transaction(async (tx) => {
            const created = await this.clinicalServicesRepository.create(
                {
                    ...restInput,
                    name: sanitizedName,
                    departmentIds,
                    professionalIds,
                    createdById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.SERVICE_CREATED,
                    entityType: 'clinical_service',
                    entityId: created.id,
                    metadata: {
                        category: created.category,
                        serviceType: created.serviceType,
                        cashPriceCents: created.cashPriceCents,
                        installmentPriceCents: created.installmentPriceCents,
                        defaultMaterialCostCents: created.defaultMaterialCostCents,
                        departmentsCount: departmentIds.length,
                        professionalsCount: professionalIds.length,
                    },
                },
                tx,
            );

            return created;
        });
    }

    async update(id: string, input: UpdateClinicalServiceInput, actorId: string): Promise<ClinicalServiceView> {
        assertActorId(actorId);

        const existing = await this.clinicalServicesRepository.findById(id);
        if (!existing) {
            throw new AppError('Serviço clínico não encontrado.', 404);
        }

        if (input.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
            throw new AppError('Este serviço foi alterado por outro usuário. Recarregue a lista antes de salvar.', 409);
        }

        let sanitizedName: string | undefined;
        if (input.name !== undefined) {
            sanitizedName = capitalizeWords(input.name);
            if (sanitizedName.length < 2) {
                throw new AppError('O nome do serviço deve ter no mínimo 2 caracteres.', 400);
            }
            const conflict = await this.clinicalServicesRepository.findByName(sanitizedName, id);
            if (conflict) {
                throw new AppError('Já existe outro serviço cadastrado com esse nome.', 409);
            }
        }

        const resolvedDepartmentIds =
            input.departmentIds !== undefined ? dedupeIds(input.departmentIds) : input.departmentId !== undefined ? (input.departmentId ? [input.departmentId] : []) : undefined;

        const resolvedProfessionalIds = input.professionalIds !== undefined ? dedupeIds(input.professionalIds) : undefined;

        if (resolvedDepartmentIds && resolvedDepartmentIds.length > 0) {
            const deptsOk = await this.clinicalServicesRepository.departmentsExist(resolvedDepartmentIds);
            if (!deptsOk) {
                throw new AppError('Um ou mais departamentos informados não foram encontrados.', 400);
            }
        }

        if (resolvedProfessionalIds && resolvedProfessionalIds.length > 0) {
            const profsOk = await this.clinicalServicesRepository.professionalsExist(resolvedProfessionalIds);
            if (!profsOk) {
                throw new AppError('Um ou mais profissionais informados não foram encontrados.', 400);
            }
        }

        const { expectedUpdatedAt: _expectedUpdatedAt, departmentId: _legacyDeptId, ...restPayload } = input;
        const updateData = {
            ...restPayload,
            ...(sanitizedName !== undefined ? { name: sanitizedName } : {}),
            ...(resolvedDepartmentIds !== undefined ? { departmentIds: resolvedDepartmentIds } : {}),
            ...(resolvedProfessionalIds !== undefined ? { professionalIds: resolvedProfessionalIds } : {}),
        };

        const changedFields = Object.keys(updateData).filter((key) => updateData[key as keyof typeof updateData] !== undefined);

        return this.clinicalServicesRepository.transaction(async (tx) => {
            const updated = await this.clinicalServicesRepository.update(id, { ...updateData, updatedById: actorId }, tx);
            if (!updated) {
                throw new AppError('Serviço clínico não encontrado.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.SERVICE_UPDATED,
                    entityType: 'clinical_service',
                    entityId: updated.id,
                    metadata: { changedFields },
                },
                tx,
            );

            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        const existing = await this.clinicalServicesRepository.findById(id);
        if (!existing) {
            throw new AppError('Serviço clínico não encontrado.', 404);
        }

        await this.clinicalServicesRepository.transaction(async (tx) => {
            await this.clinicalServicesRepository.delete(id, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.SERVICE_DELETED,
                    entityType: 'clinical_service',
                    entityId: existing.id,
                    metadata: {
                        name: existing.name,
                        category: existing.category,
                    },
                },
                tx,
            );
        });
    }
}
