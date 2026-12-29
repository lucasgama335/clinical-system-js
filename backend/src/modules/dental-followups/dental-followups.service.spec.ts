import { AppError } from '@/common/exceptions/AppError';
import { describe, expect, it, vi } from 'vitest';
import { DentalFollowupsService } from './dental-followups.service';

describe('[UNIT TEST]: DentalFollowupsService access isolation', () => {
    const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
    const OTHER_PROFESSIONAL_ID = '22222222-2222-4222-8222-222222222222';
    const PATIENT_ID = '33333333-3333-4333-8333-333333333333';
    const FOLLOWUP_ID = '44444444-4444-4444-8444-444444444444';

    function makeService(
        assertCanAccessPatient = vi.fn(async () => undefined),
        resolveListScope = vi.fn(async () => ({ scope: 'scoped' as const, actorId: ACTOR_ID })),
        permissions: string[] = ['dental-followups:show', 'dental-followups:manage'],
    ) {
        const joinedRow = {
            id: FOLLOWUP_ID,
            patientId: PATIENT_ID,
            patientName: 'Paciente Sigiloso',
            professionalId: OTHER_PROFESSIONAL_ID,
            professionalName: 'Dr. Outro',
            serviceId: '55555555-5555-4555-8555-555555555555',
            serviceName: 'Coroa',
            description: 'Prótese fixa',
            stage: 'pending',
            labelId: null,
            labelName: null,
            labelColor: null,
            toothCodes: ['11'],
            regions: [],
            color: null,
            laboratoryId: null,
            laboratoryName: null,
            laboratoryWhatsappPhone: null,
            labInstructions: 'Instrução sigilosa',
            sentDate: null,
            deliveryDueDate: null,
            isOverdue: false,
            appointmentId: null,
            financialOrderId: null,
            createdAt: new Date('2026-12-01T10:00:00Z'),
            updatedAt: new Date('2026-12-01T10:00:00Z'),
        };
        const record = {
            id: FOLLOWUP_ID,
            patientId: PATIENT_ID,
            professionalId: OTHER_PROFESSIONAL_ID,
            stage: 'pending',
            sentDate: null,
            deliveryDueDate: null,
            appointmentId: null,
            financialOrderId: null,
            updatedAt: new Date('2026-12-01T10:00:00Z'),
        };

        const findBoard = vi.fn(async () => []);
        const findPendingDentalBudgets = vi.fn(async (): Promise<{ rows: unknown[]; total: number }> => ({ rows: [], total: 0 }));
        const patientsFindById = vi.fn(async () => ({ id: PATIENT_ID, fullName: 'Paciente Sigiloso' }));
        const service = new DentalFollowupsService({
            followupsRepository: {
                transaction: async <T>(fn: (tx: never) => Promise<T>) => fn({} as never),
                findBoard,
                findJoinedById: vi.fn(async () => joinedRow),
                findRecordById: vi.fn(async () => record),
                findRecordByIdForUpdate: vi.fn(async () => record),
                findNotesByFollowupId: vi.fn(async () => []),
                findHistoryByFollowupId: vi.fn(async () => []),
                findDentalServiceById: vi.fn(async () => ({ id: '55555555-5555-4555-8555-555555555555', name: 'Coroa' })),
            } as never,
            labelsRepository: {} as never,
            laboratoriesRepository: {} as never,
            patientsRepository: { findById: patientsFindById } as never,
            usersRepository: { findById: vi.fn(async () => ({ id: ACTOR_ID, firstName: 'Dr', lastName: 'Um', email: 'dr@test.com', isActive: true })) } as never,
            appointmentsRepository: {} as never,
            financialOrdersRepository: {} as never,
            budgetsRepository: { findPendingDentalBudgets } as never,
            userPermissionsProvider: { getPermissions: vi.fn(async () => permissions) },
            patientAccessPolicy: { assertCanAccessPatient, resolveListScope },
        });
        return { service, findBoard, findPendingDentalBudgets, patientsFindById, assertCanAccessPatient, resolveListScope };
    }

    it('passa accessScope ao listar o quadro', async () => {
        const { service, findBoard, resolveListScope } = makeService();
        await service.getBoard({}, ACTOR_ID);
        expect(resolveListScope).toHaveBeenCalledWith(ACTOR_ID);
        expect(findBoard).toHaveBeenCalledWith({}, { scope: 'scoped', actorId: ACTOR_ID });
    });

    it('lista orçamentos pendentes com odontologia aplicando filtros, escopo e mapeando dentes/regiões', async () => {
        const { service, findPendingDentalBudgets, resolveListScope } = makeService(
            vi.fn(async () => undefined),
            vi.fn(async () => ({ scope: 'scoped' as const, actorId: ACTOR_ID })),
            ['dental-followups:show', 'budgets:manage'],
        );
        findPendingDentalBudgets.mockResolvedValue({
            rows: [
                {
                    patientName: 'Maria Oliveira',
                    record: {
                        budget: {
                            id: '99999999-9999-4999-8999-999999999999',
                            patientId: PATIENT_ID,
                            number: 3,
                            description: 'Reabilitação oral',
                            issueDate: '2026-12-29',
                            dueDate: null,
                            responsibleProfessionalId: OTHER_PROFESSIONAL_ID,
                            responsibleProfessionalName: 'Dr. Outro',
                            createdById: ACTOR_ID,
                            discountCents: 0,
                            totalCents: 10000,
                        },
                        items: [
                            {
                                id: 'item-1',
                                serviceId: 'service-1',
                                serviceName: 'Restauração',
                                serviceType: 'odontologia',
                                professionalId: OTHER_PROFESSIONAL_ID,
                                professionalName: 'Dr. Outro',
                                regions: [
                                    { kind: 'tooth', code: '11', priceCents: null },
                                    { kind: 'region', code: 'face', priceCents: null },
                                ],
                            },
                            {
                                id: 'item-2',
                                serviceId: 'service-2',
                                serviceName: 'Limpeza',
                                serviceType: null,
                                professionalId: OTHER_PROFESSIONAL_ID,
                                professionalName: 'Dr. Outro',
                                regions: [],
                            },
                        ],
                        financialOrder: null,
                        contract: null,
                        dentalFollowupCount: 0,
                    },
                },
            ],
            total: 1,
        });

        const result = await service.listUnapprovedBudgets(
            { page: 1, limit: 10, patient: 'Maria', treatment: 'Rest' },
            ACTOR_ID,
        );

        expect(resolveListScope).toHaveBeenCalledWith(ACTOR_ID);
        expect(findPendingDentalBudgets).toHaveBeenCalledWith({
            patient: 'Maria',
            treatment: 'Rest',
            page: 1,
            limit: 10,
            scope: { scope: 'scoped', actorId: ACTOR_ID },
            patientAccessScope: { scope: 'scoped', actorId: ACTOR_ID },
        });
        expect(result.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
        expect(result.budgets[0]).toMatchObject({
            patientName: 'Maria Oliveira',
            number: 3,
            itemsCount: 2,
            dentalItemsCount: 1,
            capabilities: { canView: true, canManage: true },
            canApprove: true,
            dentalItems: [
                {
                    serviceName: 'Restauração',
                    professionalName: 'Dr. Outro',
                    toothCodes: ['11'],
                    regions: ['Face'],
                },
            ],
        });
    });

    it('exige permissão de orçamento para listar não aprovados', async () => {
        const { service, findPendingDentalBudgets } = makeService();
        await expect(
            service.listUnapprovedBudgets(
                { page: 1, limit: 10, patient: undefined, treatment: undefined },
                ACTOR_ID,
            ),
        ).rejects.toMatchObject({
            statusCode: 403,
        });
        expect(findPendingDentalBudgets).not.toHaveBeenCalled();
    });

    it('bloqueia getById quando usuário restrito não tem vínculo com o paciente', async () => {
        const assertCanAccessPatient = vi.fn(async () => {
            throw new AppError('Acesso negado.', 403);
        });
        const { service } = makeService(assertCanAccessPatient);
        await expect(service.getById(FOLLOWUP_ID, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
        expect(assertCanAccessPatient).toHaveBeenCalledWith(ACTOR_ID, PATIENT_ID, 'dental_followup_show');
    });

    it('verifica acesso ao paciente antes de consultar patientsRepository.findById em create', async () => {
        const assertCanAccessPatient = vi.fn(async () => {
            throw new AppError('Acesso negado.', 403);
        });
        const { service, patientsFindById } = makeService(assertCanAccessPatient);
        await expect(
            service.create(
                {
                    patientId: PATIENT_ID,
                    professionalId: OTHER_PROFESSIONAL_ID,
                    serviceId: '55555555-5555-4555-8555-555555555555',
                    description: 'Teste',
                },
                ACTOR_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });
        expect(patientsFindById).not.toHaveBeenCalled();
    });

    it('bloqueia addNote, update, updateStage e updateLinks sem acesso ao paciente', async () => {
        const assertCanAccessPatient = vi.fn(async () => {
            throw new AppError('Acesso negado.', 403);
        });
        const { service } = makeService(assertCanAccessPatient);
        await expect(service.addNote(FOLLOWUP_ID, { content: 'Nota' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.update(FOLLOWUP_ID, { description: 'Nova' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.updateStage(FOLLOWUP_ID, { stage: 'pre_lab' }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.updateLinks(FOLLOWUP_ID, { appointmentId: null }, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
    });
});
