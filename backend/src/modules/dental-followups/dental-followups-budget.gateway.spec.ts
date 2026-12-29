import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DentalFollowupBudgetGateway } from './dental-followups-budget.gateway';

const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
const ITEM_A = '22222222-2222-4222-8222-222222222221';
const ITEM_B = '22222222-2222-4222-8222-222222222222';
const SERVICE_ID = '33333333-3333-4333-8333-333333333333';
const PROFESSIONAL_ID = '44444444-4444-4444-8444-444444444444';
const ACTOR_ID = '55555555-5555-4555-8555-555555555555';
const PATIENT_ID = '66666666-6666-4666-8666-666666666666';

describe('[UNIT TEST]: DentalFollowupBudgetGateway', () => {
    const findExistingBudgetItemIds = vi.fn();
    const findDentalServiceById = vi.fn();
    const create = vi.fn();
    const createHistory = vi.fn();
    const findById = vi.fn();
    const auditRecord = vi.fn();
    let gateway: DentalFollowupBudgetGateway;

    const input = {
        patientId: PATIENT_ID,
        patientName: 'Maria Oliveira',
        budgetId: BUDGET_ID,
        budgetNumber: 7,
        budgetDescription: 'Reabilitação oral',
        financialOrderId: 'order-1',
        actorId: ACTOR_ID,
        items: [
            {
                budgetItemId: ITEM_A,
                serviceId: SERVICE_ID,
                serviceName: 'Restauração',
                professionalId: PROFESSIONAL_ID,
                professionalName: 'Dr. João',
                toothCodes: ['11', '12'],
                regions: ['Face'],
            },
            {
                budgetItemId: ITEM_B,
                serviceId: SERVICE_ID,
                serviceName: 'Restauração',
                professionalId: PROFESSIONAL_ID,
                professionalName: 'Dr. João',
                toothCodes: [],
                regions: ['Maxila'],
            },
        ],
    };

    beforeEach(() => {
        findExistingBudgetItemIds.mockReset().mockResolvedValue(new Set([ITEM_B]));
        findDentalServiceById.mockReset().mockResolvedValue({
            id: SERVICE_ID,
            name: 'Restauração atualizada',
        });
        create.mockReset().mockResolvedValue({
            id: 'followup-created',
            stage: 'pre_lab',
        });
        createHistory.mockReset().mockResolvedValue({});
        findById.mockReset().mockResolvedValue({
            id: ACTOR_ID,
            firstName: 'Ana',
            lastName: 'Cardoso',
            email: 'ana@clinica.com',
            isActive: true,
        });
        auditRecord.mockReset().mockResolvedValue(undefined);
        gateway = new DentalFollowupBudgetGateway(
            { findExistingBudgetItemIds, findDentalServiceById, create, createHistory } as never,
            { findById } as never,
            { record: auditRecord, recordBestEffort: vi.fn() } as unknown as IAuditLogger,
        );
    });

    it('cria apenas itens ainda não vinculados com dentes, regiões e vínculo financeiro', async () => {
        const result = await gateway.createFromBudget({} as never, input);

        expect(result).toEqual({ createdCount: 1, existingCount: 1 });
        expect(findDentalServiceById).toHaveBeenCalledWith(SERVICE_ID, {});
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({
                patientId: PATIENT_ID,
                patientName: 'Maria Oliveira',
                professionalId: PROFESSIONAL_ID,
                professionalName: 'Ana Cardoso',
                serviceId: SERVICE_ID,
                serviceName: 'Restauração atualizada',
                description: 'Orçamento #7 — Reabilitação oral',
                toothCodes: ['11', '12'],
                regions: ['Face'],
                budgetId: BUDGET_ID,
                budgetItemId: ITEM_A,
                financialOrderId: 'order-1',
            }),
            {},
        );
        expect(createHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                followupId: 'followup-created',
                actorId: ACTOR_ID,
                actorName: 'Ana Cardoso',
                action: 'created',
            }),
            {},
        );
        expect(auditRecord).toHaveBeenCalledWith(
            expect.objectContaining({
                action: AUDIT_ACTIONS.DENTAL_FOLLOWUP_CREATED,
                entityId: 'followup-created',
                metadata: expect.objectContaining({
                    budgetId: BUDGET_ID,
                    budgetNumber: 7,
                    source: 'patient_budget',
                }),
            }),
            {},
        );
    });

    it('bloqueia serviço inativo e profissional inativo', async () => {
        findExistingBudgetItemIds.mockResolvedValue(new Set());
        findDentalServiceById.mockResolvedValue(null);
        await expect(gateway.createFromBudget({} as never, input)).rejects.toMatchObject({
            code: 'DENTAL_FOLLOWUP_SERVICE_NOT_FOUND',
        });

        findDentalServiceById.mockResolvedValue({ id: SERVICE_ID, name: 'Restauração' });
        findById.mockImplementation(async (id: string) =>
            id === ACTOR_ID
                ? { id: ACTOR_ID, firstName: 'Ana', lastName: 'Cardoso', email: 'ana@clinica.com', isActive: true }
                : { id: PROFESSIONAL_ID, firstName: 'João', lastName: 'Silva', email: 'joao@clinica.com', isActive: false },
        );
        await expect(gateway.createFromBudget({} as never, input)).rejects.toMatchObject({
            code: 'DENTAL_FOLLOWUP_PROFESSIONAL_NOT_FOUND',
        });
        expect(create).not.toHaveBeenCalled();
    });
});
