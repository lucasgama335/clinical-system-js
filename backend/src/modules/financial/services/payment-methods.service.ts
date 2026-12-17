import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IPaymentMethodsRepository, PersistPaymentMethodData } from '../repositories/payment-methods.repository';
import type {
    CreatePaymentMethodInput,
    PaymentMethodFeeItem,
    PaymentMethodView,
    PaymentMethodsListFilters,
    UpdatePaymentMethodInput,
} from '../types/financial-settings.types';

const FULL_METHODS_PERMISSIONS: readonly string[] = [
    PERMISSIONS.ALL,
    PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
    PERMISSIONS.FINANCIAL_SHOW_ALL,
];

function dedupeIds(ids: readonly string[]): string[] {
    return [...new Set(ids)];
}

function buildNormalizedFees(
    supportsInstallments: boolean,
    maxInstallments: number,
    defaultFeeBps: number,
    providedFees?: PaymentMethodFeeItem[],
): { effectiveMaxInstallments: number; effectiveDefaultFeeBps: number; fees: PaymentMethodFeeItem[] } {
    const feeMap = new Map<number, number>();
    for (const entry of providedFees ?? []) {
        feeMap.set(entry.installments, entry.feeBps);
    }

    if (!supportsInstallments) {
        const fee1x = feeMap.get(1) ?? defaultFeeBps;
        return {
            effectiveMaxInstallments: 1,
            effectiveDefaultFeeBps: fee1x,
            fees: [{ installments: 1, feeBps: fee1x }],
        };
    }

    const effectiveMaxInstallments = Math.max(2, Math.min(24, maxInstallments));
    const fees: PaymentMethodFeeItem[] = Array.from({ length: effectiveMaxInstallments }, (_, index) => {
        const installments = index + 1;
        return {
            installments,
            feeBps: feeMap.get(installments) ?? defaultFeeBps,
        };
    });

    return {
        effectiveMaxInstallments,
        effectiveDefaultFeeBps: fees[0]?.feeBps ?? defaultFeeBps,
        fees,
    };
}

export class PaymentMethodsService {
    constructor(
        private readonly paymentMethodsRepository: IPaymentMethodsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(actorId: string, filters: PaymentMethodsListFilters = {}): Promise<PaymentMethodView[]> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canSeeInactive = FULL_METHODS_PERMISSIONS.some((perm) => actorPermissions.includes(perm));

        const effectiveIsActive = canSeeInactive ? filters.isActive : true;
        return this.paymentMethodsRepository.findMany({
            ...filters,
            isActive: effectiveIsActive,
        });
    }

    async create(input: CreatePaymentMethodInput, actorId: string): Promise<PaymentMethodView> {
        assertActorId(actorId);

        const conflict = await this.paymentMethodsRepository.findByName(input.name);
        if (conflict) {
            throw new AppError('Já existe um meio de pagamento cadastrado com esse nome.', 409);
        }

        const departmentIds = dedupeIds(input.departmentIds ?? []);
        const professionalIds = dedupeIds(input.professionalIds ?? []);

        if (departmentIds.length > 0) {
            const deptsOk = await this.paymentMethodsRepository.departmentsExist(departmentIds);
            if (!deptsOk) {
                throw new AppError('Um ou mais departamentos informados não foram encontrados.', 400);
            }
        }

        if (professionalIds.length > 0) {
            const profsOk = await this.paymentMethodsRepository.professionalsExist(professionalIds);
            if (!profsOk) {
                throw new AppError('Um ou mais profissionais informados não foram encontrados.', 400);
            }
        }

        const normalized = buildNormalizedFees(
            input.supportsInstallments,
            input.maxInstallments,
            input.defaultFeeBps,
            input.fees,
        );

        const persistData: PersistPaymentMethodData & { createdById: string } = {
            name: input.name,
            pricingMode: input.pricingMode,
            supportsInstallments: input.supportsInstallments,
            maxInstallments: normalized.effectiveMaxInstallments,
            defaultFeeBps: normalized.effectiveDefaultFeeBps,
            isActive: input.isActive ?? true,
            fees: normalized.fees,
            departmentIds,
            professionalIds,
            createdById: actorId,
        };

        return this.paymentMethodsRepository.transaction(async (tx) => {
            const created = await this.paymentMethodsRepository.create(persistData, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PAYMENT_METHOD_CREATED,
                    entityType: 'payment_method',
                    entityId: created.id,
                    metadata: {
                        pricingMode: created.pricingMode,
                        supportsInstallments: created.supportsInstallments,
                        maxInstallments: created.maxInstallments,
                        departmentsCount: departmentIds.length,
                        professionalsCount: professionalIds.length,
                    },
                },
                tx,
            );

            return created;
        });
    }

    async update(id: string, input: UpdatePaymentMethodInput, actorId: string): Promise<PaymentMethodView> {
        assertActorId(actorId);

        const existing = await this.paymentMethodsRepository.findById(id);
        if (!existing) {
            throw new AppError('Meio de pagamento não encontrado.', 404);
        }

        if (input.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
            throw new AppError('Este meio de pagamento foi alterado por outro usuário. Recarregue os dados antes de salvar.', 409);
        }

        const nextName = input.name ?? existing.name;
        if (input.name !== undefined) {
            const conflict = await this.paymentMethodsRepository.findByName(nextName, id);
            if (conflict) {
                throw new AppError('Já existe outro meio de pagamento com esse nome.', 409);
            }
        }

        const nextSupportsInstallments = input.supportsInstallments ?? existing.supportsInstallments;
        const nextMaxInstallments = input.maxInstallments ?? (nextSupportsInstallments ? Math.max(2, existing.maxInstallments) : 1);
        const nextDefaultFeeBps = input.defaultFeeBps ?? existing.defaultFeeBps;
        const nextFeesSource = input.fees ?? existing.fees;

        if (nextSupportsInstallments && nextMaxInstallments < 2) {
            throw new AppError('Meios parcelados devem permitir ao menos 2 parcelas.', 400);
        }
        if (!nextSupportsInstallments && input.maxInstallments !== undefined && input.maxInstallments !== 1) {
            throw new AppError('Meios sem parcelamento devem ter máximo de 1 parcela.', 400);
        }

        const nextDepartmentIds =
            input.departmentIds !== undefined
                ? dedupeIds(input.departmentIds)
                : existing.departments.map((d) => d.id);
        const nextProfessionalIds =
            input.professionalIds !== undefined
                ? dedupeIds(input.professionalIds)
                : existing.professionals.map((p) => p.id);

        if (input.departmentIds !== undefined && nextDepartmentIds.length > 0) {
            const deptsOk = await this.paymentMethodsRepository.departmentsExist(nextDepartmentIds);
            if (!deptsOk) {
                throw new AppError('Um ou mais departamentos informados não foram encontrados.', 400);
            }
        }

        if (input.professionalIds !== undefined && nextProfessionalIds.length > 0) {
            const profsOk = await this.paymentMethodsRepository.professionalsExist(nextProfessionalIds);
            if (!profsOk) {
                throw new AppError('Um ou mais profissionais informados não foram encontrados.', 400);
            }
        }

        const normalized = buildNormalizedFees(
            nextSupportsInstallments,
            nextMaxInstallments,
            nextDefaultFeeBps,
            nextFeesSource,
        );

        const persistData: PersistPaymentMethodData & { updatedById: string } = {
            name: nextName,
            pricingMode: input.pricingMode ?? existing.pricingMode,
            supportsInstallments: nextSupportsInstallments,
            maxInstallments: normalized.effectiveMaxInstallments,
            defaultFeeBps: normalized.effectiveDefaultFeeBps,
            isActive: input.isActive ?? existing.isActive,
            fees: normalized.fees,
            departmentIds: nextDepartmentIds,
            professionalIds: nextProfessionalIds,
            updatedById: actorId,
        };

        const changedFields = Object.keys(input).filter(
            (key) => key !== 'expectedUpdatedAt' && input[key as keyof UpdatePaymentMethodInput] !== undefined,
        );

        return this.paymentMethodsRepository.transaction(async (tx) => {
            const updated = await this.paymentMethodsRepository.update(id, persistData, tx);
            if (!updated) {
                throw new AppError('Meio de pagamento não encontrado.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PAYMENT_METHOD_UPDATED,
                    entityType: 'payment_method',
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

        const existing = await this.paymentMethodsRepository.findById(id);
        if (!existing) {
            throw new AppError('Meio de pagamento não encontrado.', 404);
        }

        await this.paymentMethodsRepository.transaction(async (tx) => {
            await this.paymentMethodsRepository.delete(id, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PAYMENT_METHOD_DELETED,
                    entityType: 'payment_method',
                    entityId: existing.id,
                    metadata: { name: existing.name },
                },
                tx,
            );
        });
    }
}
