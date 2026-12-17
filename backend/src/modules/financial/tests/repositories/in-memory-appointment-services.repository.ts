import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import type { IAppointmentServicesRepository } from '../../repositories/appointment-services.repository';
import type { AppointmentServiceView, PersistAppointmentServiceItem } from '../../types/financial-orders.types';

export class InMemoryAppointmentServicesRepository implements IAppointmentServicesRepository {
    public byAppointment = new Map<string, AppointmentServiceView[]>();

    async findByAppointmentId(appointmentId: string): Promise<AppointmentServiceView[]> {
        return this.byAppointment.get(appointmentId) ?? [];
    }

    async replaceForAppointment(
        appointmentId: string,
        items: PersistAppointmentServiceItem[],
    ): Promise<AppointmentServiceView[]> {
        const now = new Date();
        const saved: AppointmentServiceView[] = items.map((item) => ({
            id: crypto.randomUUID(),
            appointmentId,
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            professionalId: item.professionalId,
            professionalName: item.professionalName,
            quantity: item.quantity,
            cashPriceCents: item.cashPriceCents,
            installmentPriceCents: item.installmentPriceCents,
            materialCostCents: item.materialCostCents,
            materialCostNotes: item.materialCostNotes,
            createdAt: now,
        }));
        this.byAppointment.set(appointmentId, saved);
        return saved;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
