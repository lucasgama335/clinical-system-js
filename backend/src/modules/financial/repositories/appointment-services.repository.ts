import { DatabaseType, TransactionClient } from '@/database';
import { appointmentServices } from '@/database/schema';
import { asc, eq } from 'drizzle-orm';
import type { AppointmentServiceView, PersistAppointmentServiceItem } from '../types/financial-orders.types';

export interface IAppointmentServicesRepository {
    findByAppointmentId(appointmentId: string): Promise<AppointmentServiceView[]>;
    replaceForAppointment(
        appointmentId: string,
        items: PersistAppointmentServiceItem[],
        db?: TransactionClient,
    ): Promise<AppointmentServiceView[]>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleAppointmentServicesRepository implements IAppointmentServicesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findByAppointmentId(
        appointmentId: string,
        db: DatabaseType | TransactionClient = this.db,
    ): Promise<AppointmentServiceView[]> {
        return db
            .select()
            .from(appointmentServices)
            .where(eq(appointmentServices.appointmentId, appointmentId))
            .orderBy(asc(appointmentServices.createdAt), asc(appointmentServices.id));
    }

    async replaceForAppointment(
        appointmentId: string,
        items: PersistAppointmentServiceItem[],
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<AppointmentServiceView[]> {
        await db.delete(appointmentServices).where(eq(appointmentServices.appointmentId, appointmentId));

        if (items.length > 0) {
            await db.insert(appointmentServices).values(
                items.map((item) => ({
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
                })),
            );
        }

        return this.findByAppointmentId(appointmentId, db);
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
