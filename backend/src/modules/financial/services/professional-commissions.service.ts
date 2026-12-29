import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IProfessionalCommissionsRepository } from '../repositories/professional-commissions.repository';
import type { ProfessionalCommissionsListQuery } from '../schemas/financial-settings.schemas';
import type {
    LinkableProfessionalView,
    ProfessionalCommissionsListResult,
    ProfessionalCommissionView,
    UpsertProfessionalCommissionInput,
} from '../types/financial-settings.types';

const ALL_COMMISSIONS_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_SETTINGS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL];

export class ProfessionalCommissionsService {
    constructor(
        private readonly professionalCommissionsRepository: IProfessionalCommissionsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async listLinkableProfessionals(): Promise<LinkableProfessionalView[]> {
        const all = await this.professionalCommissionsRepository.findAll();
        return all
            .filter((entry) => entry.professional.isActive)
            .map((entry) => ({
                id: entry.professional.id,
                name: entry.professional.name,
                departments: entry.professional.departments,
            }));
    }

    async list(query: ProfessionalCommissionsListQuery, actorId: string): Promise<ProfessionalCommissionsListResult> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canViewAll = ALL_COMMISSIONS_PERMISSIONS.some((perm) => actorPermissions.includes(perm));

        const { commissions, total } = await this.professionalCommissionsRepository.findPaginated({
            page: query.page,
            limit: query.limit,
            search: query.search,
            ...(canViewAll ? {} : { professionalId: actorId }),
        });
        const totalPages = Math.ceil(total / query.limit) || 1;

        return {
            commissions,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages,
            },
        };
    }

    async upsert(professionalId: string, input: UpsertProfessionalCommissionInput, actorId: string): Promise<ProfessionalCommissionView> {
        assertActorId(actorId);

        const exists = await this.professionalCommissionsRepository.professionalExists(professionalId);
        if (!exists) {
            throw new AppError('Profissional não encontrado.', 404);
        }

        const serviceIds = input.serviceExceptions.map((exc) => exc.serviceId);
        if (serviceIds.length > 0) {
            const servicesValid = await this.professionalCommissionsRepository.checkServicesExist(serviceIds);
            if (!servicesValid) {
                throw new AppError('Um ou mais serviços informados nas exceções não existem.', 400);
            }
        }

        return this.professionalCommissionsRepository.transaction(async (tx) => {
            const updated = await this.professionalCommissionsRepository.upsert(professionalId, { ...input, updatedById: actorId }, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PROFESSIONAL_COMMISSION_UPDATED,
                    entityType: 'professional_commission',
                    entityId: updated.rule?.id ?? professionalId,
                    subjectId: professionalId,
                    metadata: {
                        defaultPercentageBps: input.defaultPercentageBps,
                        commissionBase: input.commissionBase,
                        exceptionsCount: input.serviceExceptions.length,
                    },
                },
                tx,
            );

            return updated;
        });
    }
}
