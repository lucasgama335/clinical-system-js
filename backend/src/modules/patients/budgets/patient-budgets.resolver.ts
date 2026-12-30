import { formatProfessionalCouncilLabel } from '@/common/constants/health-councils';
import { AppError } from '@/common/exceptions/AppError';
import type { IClinicalServicesRepository } from '@/modules/financial/repositories/clinical-services.repository';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { isValidDentalRegionCode } from './patient-budgets.domain';
import { formatBudgetUserName } from './patient-budgets.mapper';
import type { CreatePatientBudgetDTO } from './patient-budgets.schemas';
import type { BudgetDentalRegionJson, ResolvedBudgetItem } from './patient-budgets.types';

export async function resolveBudgetUsersMetadata(
    usersRepository: Pick<IUsersRepository, 'findById'>,
    ids: readonly (string | null | undefined)[],
): Promise<{
    names: Map<string, string>;
    councils: Map<string, string | null>;
}> {
    const uniqueIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    const names = new Map<string, string>();
    const councils = new Map<string, string | null>();
    const entries = await Promise.all(
        uniqueIds.map(async (id) => {
            const user = await usersRepository.findById(id);
            return [id, user] as const;
        }),
    );
    for (const [id, user] of entries) {
        if (user) {
            names.set(id, formatBudgetUserName(user));
            councils.set(id, formatProfessionalCouncilLabel(user) ?? null);
        } else {
            councils.set(id, null);
        }
    }
    return { names, councils };
}

export async function resolveBudgetItems(
    deps: {
        clinicalServicesRepository: Pick<IClinicalServicesRepository, 'findById'>;
        usersRepository: Pick<IUsersRepository, 'findById'>;
    },
    items: CreatePatientBudgetDTO['items'],
): Promise<ResolvedBudgetItem[]> {
    const resolved: ResolvedBudgetItem[] = [];
    for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const service = await deps.clinicalServicesRepository.findById(item.serviceId);
        if (!service) {
            throw new AppError(`Serviço clínico do item ${index + 1} não encontrado.`, 400);
        }
        const professional = await deps.usersRepository.findById(item.professionalId);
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
            professionalName: formatBudgetUserName(professional),
            singleValueForRegions: item.singleValueForRegions !== false,
            totalPriceCents,
            regions,
            sortOrder: index,
        });
    }
    return resolved;
}
