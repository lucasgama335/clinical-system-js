import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { canManageProfessionalSchedule, canReadAppointment, resolveAppointmentAccessPolicy } from '@/modules/appointments/appointments-access-policy';
import type { IAppointmentGrantsRepository } from '@/modules/appointments/repositories/appointment-grants.repository';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IAppointmentServicesRepository } from '../repositories/appointment-services.repository';
import type { IClinicalServicesRepository } from '../repositories/clinical-services.repository';
import type { IFinancialOrdersRepository } from '../repositories/financial-orders.repository';
import type { AppointmentFinancialSummaryView, AppointmentServiceView, PersistAppointmentServiceItem, SetAppointmentServiceItemInput } from '../types/financial-orders.types';

const FINANCIAL_READ_SUMMARY_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE];

const FINANCIAL_WRITE_APPOINTMENT_SERVICES_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE];

export class AppointmentServicesService {
    constructor(
        private readonly appointmentServicesRepository: IAppointmentServicesRepository,
        private readonly financialOrdersRepository: IFinancialOrdersRepository,
        private readonly clinicalServicesRepository: IClinicalServicesRepository,
        private readonly appointmentsRepository: Pick<IAppointmentsRepository, 'findById'>,
        private readonly appointmentGrantsRepository: Pick<IAppointmentGrantsRepository, 'findActiveGrantsForUser'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private async assertAppointmentReadAccess(appointmentId: string, actorId: string) {
        assertActorId(actorId);
        const appointment = await this.appointmentsRepository.findById(appointmentId, false);
        if (!appointment) {
            throw new AppError('Agendamento não encontrado.', 404);
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (FINANCIAL_READ_SUMMARY_PERMISSIONS.some((perm) => actorPermissions.includes(perm))) {
            return { appointment, actorPermissions };
        }

        const { policy } = await resolveAppointmentAccessPolicy(
            {
                userPermissionsProvider: this.userPermissionsProvider,
                grantsRepository: this.appointmentGrantsRepository,
                auditLogger: this.auditLogger,
            },
            actorId,
            'appointment_financial_summary',
            appointmentId,
        );

        if (!canReadAppointment(appointment, policy)) {
            throw new AppError('Você não possui acesso a este agendamento.', 403);
        }

        return { appointment, actorPermissions };
    }

    async getAppointmentSummary(appointmentId: string, actorId: string): Promise<AppointmentFinancialSummaryView> {
        const { actorPermissions } = await this.assertAppointmentReadAccess(appointmentId, actorId);

        const canReadAllFinancial = FINANCIAL_READ_SUMMARY_PERMISSIONS.some((perm) => actorPermissions.includes(perm));
        const canReadOwnFinancial = actorPermissions.includes(PERMISSIONS.FINANCIAL_SHOW);

        const [services, rawOrder] = await Promise.all([
            this.appointmentServicesRepository.findByAppointmentId(appointmentId),
            canReadAllFinancial || canReadOwnFinancial ? this.financialOrdersRepository.findActiveByAppointmentId(appointmentId) : Promise.resolve(null),
        ]);

        let order = rawOrder;
        if (order && !canReadAllFinancial) {
            const ownItems = order.items
                .filter((item) => item.professionalId === actorId)
                .map((item) => ({ ...item, clinicAmountCents: 0 }));
            order = ownItems.length > 0 ? { ...order, items: ownItems } : null;
        }

        return { services, order };
    }

    async setAppointmentServices(appointmentId: string, items: SetAppointmentServiceItemInput[], actorId: string): Promise<AppointmentServiceView[]> {
        assertActorId(actorId);

        const appointment = await this.appointmentsRepository.findById(appointmentId, false);
        if (!appointment) {
            throw new AppError('Agendamento não encontrado.', 404);
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const hasFinancialWrite = FINANCIAL_WRITE_APPOINTMENT_SERVICES_PERMISSIONS.some((p) => actorPermissions.includes(p));

        if (!hasFinancialWrite) {
            const { policy } = await resolveAppointmentAccessPolicy(
                {
                    userPermissionsProvider: this.userPermissionsProvider,
                    grantsRepository: this.appointmentGrantsRepository,
                    auditLogger: this.auditLogger,
                },
                actorId,
                'appointment_services_update',
                appointmentId,
            );

            const canManageUpdate = canManageProfessionalSchedule(appointment.professionalId, policy, actorPermissions, PERMISSIONS.APPOINTMENTS_UPDATE);
            const canManageCreate = canManageProfessionalSchedule(appointment.professionalId, policy, actorPermissions, PERMISSIONS.APPOINTMENTS_CREATE);
            if (!canManageUpdate && !canManageCreate) {
                throw new AppError('Você não possui permissão para editar os serviços deste agendamento.', 403);
            }
        }

        const existingOrder = await this.financialOrdersRepository.findActiveByAppointmentId(appointmentId);
        if (existingOrder && existingOrder.status === 'paid') {
            throw new AppError('Este agendamento já possui lançamento financeiro quitado. Edite o lançamento financeiro diretamente caso necessário.', 409);
        }

        const resolvedItems: PersistAppointmentServiceItem[] = [];
        const userNameCache = new Map<string, string>();

        for (const item of items) {
            const service = await this.clinicalServicesRepository.findById(item.serviceId);
            if (!service) {
                throw new AppError('Um ou mais serviços selecionados não foram encontrados no catálogo.', 400);
            }

            const targetProfessionalId = item.professionalId ?? appointment.professionalId ?? null;
            let professionalName: string | null = appointment.professionalName ?? null;

            if (targetProfessionalId && targetProfessionalId !== appointment.professionalId) {
                let cached = userNameCache.get(targetProfessionalId);
                if (!cached) {
                    const user = await this.usersRepository.findById(targetProfessionalId);
                    if (!user) {
                        throw new AppError('Profissional executor informado não foi encontrado.', 400);
                    }
                    cached = `${user.firstName} ${user.lastName}`.trim();
                    userNameCache.set(targetProfessionalId, cached);
                }
                professionalName = cached;
            }

            resolvedItems.push({
                appointmentId,
                serviceId: service.id,
                serviceName: service.name,
                category: service.category,
                professionalId: targetProfessionalId,
                professionalName,
                quantity: item.quantity,
                cashPriceCents: service.cashPriceCents,
                installmentPriceCents: service.installmentPriceCents,
                materialCostCents: item.materialCostCents ?? service.defaultMaterialCostCents * item.quantity,
                materialCostNotes: item.materialCostNotes ?? null,
            });
        }

        return this.appointmentServicesRepository.transaction((tx) => this.appointmentServicesRepository.replaceForAppointment(appointmentId, resolvedItems, tx));
    }
}
