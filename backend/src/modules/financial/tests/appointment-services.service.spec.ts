import { PERMISSIONS } from '@/common/constants/permissions';
import type { IAppointmentGrantsRepository } from '@/modules/appointments/repositories/appointment-grants.repository';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import type { AppointmentDetailView } from '@/modules/appointments/types/appointments.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppointmentServicesService } from '../services/appointment-services.service';
import { InMemoryAppointmentServicesRepository } from './repositories/in-memory-appointment-services.repository';
import { InMemoryClinicalServicesRepository } from './repositories/in-memory-clinical-services.repository';
import { InMemoryFinancialOrdersRepository } from './repositories/in-memory-financial-orders.repository';

const DOCTOR_ID = '11111111-1111-4111-8111-111111111111';
const RECEPTIONIST_ID = '11111111-1111-4111-8111-111111111112';
const APPOINTMENT_ID = '22222222-2222-4222-8222-222222222221';

describe('[UNIT TEST]: Módulo Financeiro - AppointmentServicesService', () => {
    let appointmentServicesRepo: InMemoryAppointmentServicesRepository;
    let ordersRepo: InMemoryFinancialOrdersRepository;
    let servicesRepo: InMemoryClinicalServicesRepository;
    let appointmentsById: Map<string, AppointmentDetailView>;
    let serviceId: string;
    let service: AppointmentServicesService;

    beforeEach(async () => {
        appointmentServicesRepo = new InMemoryAppointmentServicesRepository();
        ordersRepo = new InMemoryFinancialOrdersRepository();
        servicesRepo = new InMemoryClinicalServicesRepository();

        const createdService = await servicesRepo.create({
            name: 'Limpeza Dental',
            category: 'procedure',
            cashPriceCents: 18000,
            installmentPriceCents: 20000,
            defaultMaterialCostCents: 2500,
            createdById: DOCTOR_ID,
        });
        serviceId = createdService.id;

        appointmentsById = new Map([
            [
                APPOINTMENT_ID,
                {
                    id: APPOINTMENT_ID,
                    patientId: '33333333-3333-4333-8333-333333333331',
                    patientName: 'Carlos Mendes',
                    patientAvatarUrl: null,
                    professionalId: DOCTOR_ID,
                    professionalName: 'Dra. Ana',
                    professionalAvatarUrl: null,
                    departmentId: null,
                    departmentName: null,
                    date: '2026-12-18',
                    startTime: '09:00',
                    endTime: '09:30',
                    startsAt: new Date(),
                    endsAt: new Date(),
                    type: 'procedure',
                    status: 'scheduled',
                    waitingRoomAt: null,
                    inProgressAt: null,
                    completedAt: null,
                    attendanceDurationSeconds: null,
                    notes: null,
                    createdById: RECEPTIONIST_ID,
                    updatedById: null,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                    linkedPatient: null,
                },
            ],
        ]);

        const mockAppointmentsRepo = {
            findById: async (id: string) => appointmentsById.get(id) ?? null,
        } as Pick<IAppointmentsRepository, 'findById'>;

        const mockGrantsRepo = {
            findActiveGrantsForUser: async () => ({ readProfessionalIds: [], manageProfessionalIds: [] }),
        } as Pick<IAppointmentGrantsRepository, 'findActiveGrantsForUser'>;

        const mockUsersRepo = {
            findById: async () => null,
        } as Pick<IUsersRepository, 'findById'>;

        const mockPerms = {
            getPermissions: async (uid: string) =>
                uid === RECEPTIONIST_ID ? [PERMISSIONS.APPOINTMENTS_SHOW_ALL, PERMISSIONS.APPOINTMENTS_UPDATE] : [PERMISSIONS.APPOINTMENTS_SHOW],
        } as unknown as IUserPermissionsProvider;

        service = new AppointmentServicesService(
            appointmentServicesRepo,
            ordersRepo,
            servicesRepo,
            mockAppointmentsRepo,
            mockGrantsRepo,
            mockUsersRepo,
            mockPerms,
        );
    });

    it('deve salvar serviços planejados pré-preenchendo custo de material e bloquear se comanda já estiver paga', async () => {
        const saved = await service.setAppointmentServices(
            APPOINTMENT_ID,
            [{ serviceId, quantity: 2 }],
            RECEPTIONIST_ID,
        );

        expect(saved).toHaveLength(1);
        expect(saved[0]?.materialCostCents).toBe(5000);
        expect(saved[0]?.professionalId).toBe(DOCTOR_ID);

        const summary = await service.getAppointmentSummary(APPOINTMENT_ID, DOCTOR_ID);
        expect(summary.services).toHaveLength(1);
        expect(summary.order).toBeNull();

        await ordersRepo.create({
            patientId: '33333333-3333-4333-8333-333333333331',
            patientName: 'Carlos Mendes',
            appointmentId: APPOINTMENT_ID,
            billingType: 'private',
            pricingMode: 'cash',
            notes: null,
            occurredAt: new Date(),
            actorId: RECEPTIONIST_ID,
            calculated: {
                status: 'paid',
                subtotalCents: 36000,
                discountCents: 0,
                grossTotalCents: 36000,
                totalPaidCents: 36000,
                totalFeeCents: 0,
                totalMaterialCostCents: 5000,
                netTotalCents: 36000,
                items: [],
                payments: [],
            },
        });

        await expect(
            service.setAppointmentServices(APPOINTMENT_ID, [{ serviceId, quantity: 1 }], RECEPTIONIST_ID),
        ).rejects.toMatchObject({ statusCode: 409 });
    });
});
