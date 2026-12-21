import { DatabaseType, TransactionClient } from '@/database';
import {
    departments,
    queueCallEvents,
    queueDailyCounters,
    queueTickets,
    serviceLocations,
    tvDisplayDepartments,
    tvDisplayDevices,
    tvDisplayLocations,
    tvDisplays,
    userServiceLocations,
    users,
} from '@/database/schema';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type {
    CreateServiceLocationInput,
    CreateTvDisplayInput,
    QueueTicketListFilters,
    QueueTicketRecord,
    ServiceLocationLinkedUserSummary,
    ServiceLocationRecord,
    ServiceLocationUserOptionView,
    ServiceLocationView,
    TvDisplayDeviceRecord,
    TvDisplayDeviceView,
    TvDisplayRecord,
    TvDisplayView,
    UpdateServiceLocationInput,
    UpdateTvDisplayInput,
    UserServiceLocationLinkView,
} from './queue-panel.types';

const ACTIVE_TICKET_STATUSES = ['waiting', 'called', 'in_service'] as const;

type QueueTicketInsert = typeof queueTickets.$inferInsert;
type QueueTicketUpdate = Partial<Omit<QueueTicketInsert, 'id' | 'createdAt' | 'createdById'>>;
type QueueCallEventInsert = typeof queueCallEvents.$inferInsert;

export interface IQueuePanelRepository {
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;

    listServiceLocations(onlyActive?: boolean): Promise<ServiceLocationView[]>;
    findServiceLocationById(id: string): Promise<ServiceLocationView | null>;
    findServiceLocationByName(name: string): Promise<ServiceLocationView | null>;
    findServiceLocationByCode(code: string): Promise<ServiceLocationView | null>;
    createServiceLocation(data: CreateServiceLocationInput, actorId: string): Promise<ServiceLocationView>;
    updateServiceLocation(id: string, data: UpdateServiceLocationInput, actorId: string): Promise<ServiceLocationView | null>;
    deleteServiceLocation(id: string): Promise<ServiceLocationView | null>;
    findUserServiceLocationLink(userId: string): Promise<UserServiceLocationLinkView | null>;
    upsertUserServiceLocationLink(userId: string, locationId: string, actorId: string): Promise<void>;
    deleteUserServiceLocationLink(userId: string): Promise<void>;
    listServiceLocationUserOptions(search?: string): Promise<ServiceLocationUserOptionView[]>;

    listTvDisplays(): Promise<TvDisplayView[]>;
    findTvDisplayById(id: string): Promise<TvDisplayView | null>;
    findTvDisplayByName(name: string): Promise<TvDisplayRecord | null>;
    createTvDisplay(data: CreateTvDisplayInput, actorId: string): Promise<TvDisplayView>;
    updateTvDisplay(id: string, data: UpdateTvDisplayInput, actorId: string): Promise<TvDisplayView | null>;
    deleteTvDisplay(id: string): Promise<TvDisplayRecord | null>;
    listTvDisplayDevices(displayId: string): Promise<TvDisplayDeviceView[]>;
    findActiveTvDeviceByTokenHash(tokenHash: string): Promise<{ device: TvDisplayDeviceRecord; display: TvDisplayRecord } | null>;
    createTvDisplayDevice(input: {
        tvDisplayId: string;
        tokenHash: string;
        label: string | null;
        ipAddress: string | null;
        userAgent: string | null;
        pairedById: string;
    }): Promise<TvDisplayDeviceRecord>;
    revokeTvDisplayDevice(displayId: string, deviceId: string, revokedAt: Date): Promise<TvDisplayDeviceRecord | null>;
    touchTvDisplayDevice(deviceId: string, lastSeenAt: Date): Promise<void>;

    listQueueTickets(filters: QueueTicketListFilters): Promise<QueueTicketRecord[]>;
    findQueueTicketById(id: string, tx?: TransactionClient): Promise<QueueTicketRecord | null>;
    findQueueTicketByIdForUpdate(id: string, tx: TransactionClient): Promise<QueueTicketRecord | null>;
    findActiveQueueTicketByAppointmentId(appointmentId: string, tx?: TransactionClient): Promise<QueueTicketRecord | null>;
    findActiveQueueTicketsByAppointmentIds(appointmentIds: string[]): Promise<QueueTicketRecord[]>;
    nextDailySequence(clinicDate: string, prefix: string, tx?: TransactionClient): Promise<number>;
    insertQueueTicket(data: QueueTicketInsert, tx?: TransactionClient): Promise<QueueTicketRecord>;
    updateQueueTicket(id: string, data: QueueTicketUpdate, tx?: TransactionClient): Promise<QueueTicketRecord | null>;
    insertQueueCallEvent(data: QueueCallEventInsert, tx?: TransactionClient): Promise<void>;
}

export class DrizzleQueuePanelRepository implements IQueuePanelRepository {
    constructor(private readonly db: DatabaseType) {}

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }

    private async getLinkedUsersByLocationIds(
        locationIds: string[],
    ): Promise<Map<string, ServiceLocationLinkedUserSummary[]>> {
        const map = new Map<string, ServiceLocationLinkedUserSummary[]>();
        if (locationIds.length === 0) return map;
        const rows = await this.db
            .select({
                locationId: userServiceLocations.locationId,
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
            })
            .from(userServiceLocations)
            .innerJoin(users, eq(userServiceLocations.userId, users.id))
            .where(inArray(userServiceLocations.locationId, locationIds))
            .orderBy(asc(users.firstName), asc(users.lastName));
        for (const row of rows) {
            const list = map.get(row.locationId) ?? [];
            list.push({
                id: row.id,
                name: `${row.firstName} ${row.lastName}`.trim(),
                email: row.email,
            });
            map.set(row.locationId, list);
        }
        return map;
    }

    private async buildServiceLocationView(
        location: ServiceLocationRecord,
        departmentName: string | null,
    ): Promise<ServiceLocationView> {
        const linkedMap = await this.getLinkedUsersByLocationIds([location.id]);
        return {
            ...location,
            departmentName,
            linkedUsers: linkedMap.get(location.id) ?? [],
        };
    }

    async listServiceLocations(onlyActive = false): Promise<ServiceLocationView[]> {
        const rows = await this.db
            .select({ location: serviceLocations, departmentName: departments.name })
            .from(serviceLocations)
            .leftJoin(departments, eq(serviceLocations.departmentId, departments.id))
            .where(onlyActive ? eq(serviceLocations.isActive, true) : undefined)
            .orderBy(asc(serviceLocations.displayOrder), asc(serviceLocations.name));
        if (rows.length === 0) return [];
        const linkedMap = await this.getLinkedUsersByLocationIds(rows.map((row) => row.location.id));
        return rows.map((row) => ({
            ...row.location,
            departmentName: row.departmentName ?? null,
            linkedUsers: linkedMap.get(row.location.id) ?? [],
        }));
    }

    async findServiceLocationById(id: string): Promise<ServiceLocationView | null> {
        const [row] = await this.db
            .select({ location: serviceLocations, departmentName: departments.name })
            .from(serviceLocations)
            .leftJoin(departments, eq(serviceLocations.departmentId, departments.id))
            .where(eq(serviceLocations.id, id))
            .limit(1);
        return row ? this.buildServiceLocationView(row.location, row.departmentName ?? null) : null;
    }

    async findServiceLocationByName(name: string): Promise<ServiceLocationView | null> {
        const [row] = await this.db
            .select({ location: serviceLocations, departmentName: departments.name })
            .from(serviceLocations)
            .leftJoin(departments, eq(serviceLocations.departmentId, departments.id))
            .where(sql`lower(${serviceLocations.name}) = lower(${name})`)
            .limit(1);
        return row ? this.buildServiceLocationView(row.location, row.departmentName ?? null) : null;
    }

    async findServiceLocationByCode(code: string): Promise<ServiceLocationView | null> {
        const [row] = await this.db
            .select({ location: serviceLocations, departmentName: departments.name })
            .from(serviceLocations)
            .leftJoin(departments, eq(serviceLocations.departmentId, departments.id))
            .where(sql`lower(${serviceLocations.code}) = lower(${code})`)
            .limit(1);
        return row ? this.buildServiceLocationView(row.location, row.departmentName ?? null) : null;
    }

    async createServiceLocation(data: CreateServiceLocationInput, actorId: string): Promise<ServiceLocationView> {
        const [created] = await this.db
            .insert(serviceLocations)
            .values({
                name: data.name,
                code: data.code,
                kind: data.kind,
                departmentId: data.departmentId,
                isActive: data.isActive,
                displayOrder: data.displayOrder,
                createdById: actorId,
                updatedById: null,
            })
            .returning();
        const view = await this.findServiceLocationById(created.id);
        if (!view) throw new Error('Local de atendimento criado não encontrado.');
        return view;
    }

    async updateServiceLocation(id: string, data: UpdateServiceLocationInput, actorId: string): Promise<ServiceLocationView | null> {
        const [updated] = await this.db
            .update(serviceLocations)
            .set({ ...data, updatedById: actorId, updatedAt: new Date() })
            .where(eq(serviceLocations.id, id))
            .returning();
        if (!updated) return null;
        return this.findServiceLocationById(updated.id);
    }

    async deleteServiceLocation(id: string): Promise<ServiceLocationView | null> {
        const [deleted] = await this.db.delete(serviceLocations).where(eq(serviceLocations.id, id)).returning();
        if (!deleted) return null;
        return { ...deleted, departmentName: null, linkedUsers: [] };
    }

    async findUserServiceLocationLink(userId: string): Promise<UserServiceLocationLinkView | null> {
        const [row] = await this.db
            .select({
                locationId: userServiceLocations.locationId,
                locationName: serviceLocations.name,
            })
            .from(userServiceLocations)
            .leftJoin(serviceLocations, eq(userServiceLocations.locationId, serviceLocations.id))
            .where(eq(userServiceLocations.userId, userId))
            .limit(1);
        return row ? { locationId: row.locationId, locationName: row.locationName ?? null } : null;
    }

    async upsertUserServiceLocationLink(userId: string, locationId: string, actorId: string): Promise<void> {
        await this.db
            .insert(userServiceLocations)
            .values({ userId, locationId, createdById: actorId })
            .onConflictDoUpdate({
                target: userServiceLocations.userId,
                set: { locationId, createdById: actorId },
            });
    }

    async deleteUserServiceLocationLink(userId: string): Promise<void> {
        await this.db.delete(userServiceLocations).where(eq(userServiceLocations.userId, userId));
    }

    async listServiceLocationUserOptions(search?: string): Promise<ServiceLocationUserOptionView[]> {
        const conditions = [eq(users.isActive, true)];
        const normalizedSearch = search?.trim();
        if (normalizedSearch) {
            const escaped = normalizedSearch.replace(/[\\%_]/g, '\\$&');
            const pattern = `%${escaped}%`;
            conditions.push(
                or(
                    sql`concat(${users.firstName}, ' ', ${users.lastName}) ilike ${pattern}`,
                    ilike(users.email, pattern),
                )!,
            );
        }
        const rows = await this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
                linkedLocationId: userServiceLocations.locationId,
                linkedLocationName: serviceLocations.name,
            })
            .from(users)
            .leftJoin(userServiceLocations, eq(userServiceLocations.userId, users.id))
            .leftJoin(serviceLocations, eq(userServiceLocations.locationId, serviceLocations.id))
            .where(and(...conditions))
            .orderBy(asc(users.firstName), asc(users.lastName))
            .limit(200);
        return rows.map((row) => ({
            id: row.id,
            name: `${row.firstName} ${row.lastName}`.trim(),
            email: row.email,
            linkedLocationId: row.linkedLocationId ?? null,
            linkedLocationName: row.linkedLocationName ?? null,
        }));
    }

    async listTvDisplays(): Promise<TvDisplayView[]> {
        const rows = await this.db.select().from(tvDisplays).orderBy(asc(tvDisplays.name));
        if (rows.length === 0) return [];
        const ids = rows.map((row) => row.id);
        const [departmentRows, locationRows, deviceRows] = await Promise.all([
            this.db.select().from(tvDisplayDepartments).where(inArray(tvDisplayDepartments.tvDisplayId, ids)),
            this.db.select().from(tvDisplayLocations).where(inArray(tvDisplayLocations.tvDisplayId, ids)),
            this.db
                .select({ tvDisplayId: tvDisplayDevices.tvDisplayId, total: count() })
                .from(tvDisplayDevices)
                .where(and(inArray(tvDisplayDevices.tvDisplayId, ids), isNull(tvDisplayDevices.revokedAt)))
                .groupBy(tvDisplayDevices.tvDisplayId),
        ]);
        const departmentMap = new Map<string, string[]>();
        for (const row of departmentRows) {
            const list = departmentMap.get(row.tvDisplayId) ?? [];
            list.push(row.departmentId);
            departmentMap.set(row.tvDisplayId, list);
        }
        const locationMap = new Map<string, string[]>();
        for (const row of locationRows) {
            const list = locationMap.get(row.tvDisplayId) ?? [];
            list.push(row.locationId);
            locationMap.set(row.tvDisplayId, list);
        }
        const deviceCountMap = new Map(deviceRows.map((row) => [row.tvDisplayId, Number(row.total)]));
        return rows.map((display) => ({
            ...display,
            departmentIds: departmentMap.get(display.id) ?? [],
            locationIds: locationMap.get(display.id) ?? [],
            activeDevicesCount: deviceCountMap.get(display.id) ?? 0,
        }));
    }

    async findTvDisplayById(id: string): Promise<TvDisplayView | null> {
        const all = await this.listTvDisplays();
        return all.find((display) => display.id === id) ?? null;
    }

    async findTvDisplayByName(name: string): Promise<TvDisplayRecord | null> {
        const [row] = await this.db
            .select()
            .from(tvDisplays)
            .where(sql`lower(${tvDisplays.name}) = lower(${name})`)
            .limit(1);
        return row ?? null;
    }

    async createTvDisplay(data: CreateTvDisplayInput, actorId: string): Promise<TvDisplayView> {
        const created = await this.db.transaction(async (tx) => {
            const [row] = await tx
                .insert(tvDisplays)
                .values({
                    name: data.name,
                    description: data.description,
                    patientDisplayMode: data.patientDisplayMode,
                    showProfessionalName: data.showProfessionalName,
                    showUpcomingQueue: data.showUpcomingQueue,
                    soundEnabled: data.soundEnabled,
                    ttsEnabled: data.ttsEnabled,
                    theme: data.theme,
                    footerMessage: data.footerMessage,
                    isActive: data.isActive,
                    createdById: actorId,
                    updatedById: null,
                })
                .returning();
            if (data.departmentIds.length > 0) {
                await tx
                    .insert(tvDisplayDepartments)
                    .values(data.departmentIds.map((departmentId) => ({ tvDisplayId: row.id, departmentId })));
            }
            if (data.locationIds.length > 0) {
                await tx
                    .insert(tvDisplayLocations)
                    .values(data.locationIds.map((locationId) => ({ tvDisplayId: row.id, locationId })));
            }
            return row;
        });
        const view = await this.findTvDisplayById(created.id);
        if (!view) throw new Error('Painel de TV criado não encontrado.');
        return view;
    }

    async updateTvDisplay(id: string, data: UpdateTvDisplayInput, actorId: string): Promise<TvDisplayView | null> {
        const updated = await this.db.transaction(async (tx) => {
            const patch: Record<string, unknown> = { updatedById: actorId, updatedAt: new Date() };
            const fields = [
                'name',
                'description',
                'patientDisplayMode',
                'showProfessionalName',
                'showUpcomingQueue',
                'soundEnabled',
                'ttsEnabled',
                'theme',
                'footerMessage',
                'isActive',
            ] as const;
            for (const field of fields) {
                if (data[field] !== undefined) {
                    patch[field] = data[field];
                }
            }
            const [row] = await tx.update(tvDisplays).set(patch).where(eq(tvDisplays.id, id)).returning();
            if (!row) return null;
            if (data.departmentIds !== undefined) {
                await tx.delete(tvDisplayDepartments).where(eq(tvDisplayDepartments.tvDisplayId, id));
                if (data.departmentIds.length > 0) {
                    await tx
                        .insert(tvDisplayDepartments)
                        .values(data.departmentIds.map((departmentId) => ({ tvDisplayId: id, departmentId })));
                }
            }
            if (data.locationIds !== undefined) {
                await tx.delete(tvDisplayLocations).where(eq(tvDisplayLocations.tvDisplayId, id));
                if (data.locationIds.length > 0) {
                    await tx
                        .insert(tvDisplayLocations)
                        .values(data.locationIds.map((locationId) => ({ tvDisplayId: id, locationId })));
                }
            }
            return row;
        });
        if (!updated) return null;
        return this.findTvDisplayById(updated.id);
    }

    async deleteTvDisplay(id: string): Promise<TvDisplayRecord | null> {
        const [deleted] = await this.db.delete(tvDisplays).where(eq(tvDisplays.id, id)).returning();
        return deleted ?? null;
    }

    async listTvDisplayDevices(displayId: string): Promise<TvDisplayDeviceView[]> {
        const rows = await this.db
            .select({ device: tvDisplayDevices, firstName: users.firstName, lastName: users.lastName })
            .from(tvDisplayDevices)
            .leftJoin(users, eq(tvDisplayDevices.pairedById, users.id))
            .where(eq(tvDisplayDevices.tvDisplayId, displayId))
            .orderBy(desc(tvDisplayDevices.createdAt));
        return rows.map((row) => ({
            id: row.device.id,
            tvDisplayId: row.device.tvDisplayId,
            label: row.device.label,
            ipAddress: row.device.ipAddress ?? null,
            userAgent: row.device.userAgent,
            lastSeenAt: row.device.lastSeenAt,
            revokedAt: row.device.revokedAt,
            pairedById: row.device.pairedById,
            pairedByName: row.firstName ? `${row.firstName} ${row.lastName ?? ''}`.trim() : null,
            createdAt: row.device.createdAt,
        }));
    }

    async findActiveTvDeviceByTokenHash(tokenHash: string): Promise<{ device: TvDisplayDeviceRecord; display: TvDisplayRecord } | null> {
        const [row] = await this.db
            .select({ device: tvDisplayDevices, display: tvDisplays })
            .from(tvDisplayDevices)
            .innerJoin(tvDisplays, eq(tvDisplayDevices.tvDisplayId, tvDisplays.id))
            .where(and(eq(tvDisplayDevices.tokenHash, tokenHash), isNull(tvDisplayDevices.revokedAt)))
            .limit(1);
        return row ?? null;
    }

    async createTvDisplayDevice(input: {
        tvDisplayId: string;
        tokenHash: string;
        label: string | null;
        ipAddress: string | null;
        userAgent: string | null;
        pairedById: string;
    }): Promise<TvDisplayDeviceRecord> {
        const [created] = await this.db.insert(tvDisplayDevices).values(input).returning();
        return created;
    }

    async revokeTvDisplayDevice(displayId: string, deviceId: string, revokedAt: Date): Promise<TvDisplayDeviceRecord | null> {
        const [updated] = await this.db
            .update(tvDisplayDevices)
            .set({ revokedAt })
            .where(
                and(
                    eq(tvDisplayDevices.id, deviceId),
                    eq(tvDisplayDevices.tvDisplayId, displayId),
                    isNull(tvDisplayDevices.revokedAt),
                ),
            )
            .returning();
        return updated ?? null;
    }

    async touchTvDisplayDevice(deviceId: string, lastSeenAt: Date): Promise<void> {
        await this.db.update(tvDisplayDevices).set({ lastSeenAt }).where(eq(tvDisplayDevices.id, deviceId));
    }

    async listQueueTickets(filters: QueueTicketListFilters): Promise<QueueTicketRecord[]> {
        const conditions = [eq(queueTickets.clinicDate, filters.clinicDate)];
        if (filters.status) conditions.push(eq(queueTickets.status, filters.status));
        if (filters.departmentId) conditions.push(eq(queueTickets.departmentId, filters.departmentId));
        if (filters.professionalId) conditions.push(eq(queueTickets.professionalId, filters.professionalId));
        return this.db
            .select()
            .from(queueTickets)
            .where(and(...conditions))
            .orderBy(desc(queueTickets.createdAt));
    }

    async findQueueTicketById(id: string, tx?: TransactionClient): Promise<QueueTicketRecord | null> {
        const executor = tx ?? this.db;
        const [row] = await executor.select().from(queueTickets).where(eq(queueTickets.id, id)).limit(1);
        return row ?? null;
    }

    async findQueueTicketByIdForUpdate(id: string, tx: TransactionClient): Promise<QueueTicketRecord | null> {
        const [row] = await tx.select().from(queueTickets).where(eq(queueTickets.id, id)).for('update');
        return row ?? null;
    }

    async findActiveQueueTicketByAppointmentId(appointmentId: string, tx?: TransactionClient): Promise<QueueTicketRecord | null> {
        const executor = tx ?? this.db;
        const [row] = await executor
            .select()
            .from(queueTickets)
            .where(and(eq(queueTickets.appointmentId, appointmentId), inArray(queueTickets.status, [...ACTIVE_TICKET_STATUSES])))
            .orderBy(desc(queueTickets.createdAt))
            .limit(1);
        return row ?? null;
    }

    async findActiveQueueTicketsByAppointmentIds(appointmentIds: string[]): Promise<QueueTicketRecord[]> {
        if (appointmentIds.length === 0) return [];
        return this.db
            .select()
            .from(queueTickets)
            .where(and(inArray(queueTickets.appointmentId, appointmentIds), inArray(queueTickets.status, [...ACTIVE_TICKET_STATUSES])));
    }

    async nextDailySequence(clinicDate: string, prefix: string, tx?: TransactionClient): Promise<number> {
        const executor = tx ?? this.db;
        const [row] = await executor
            .insert(queueDailyCounters)
            .values({ clinicDate, prefix, lastNumber: 1 })
            .onConflictDoUpdate({
                target: [queueDailyCounters.clinicDate, queueDailyCounters.prefix],
                set: { lastNumber: sql`${queueDailyCounters.lastNumber} + 1` },
            })
            .returning({ lastNumber: queueDailyCounters.lastNumber });
        return row.lastNumber;
    }

    async insertQueueTicket(data: QueueTicketInsert, tx?: TransactionClient): Promise<QueueTicketRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor.insert(queueTickets).values(data).returning();
        return created;
    }

    async updateQueueTicket(id: string, data: QueueTicketUpdate, tx?: TransactionClient): Promise<QueueTicketRecord | null> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(queueTickets)
            .set({ ...data, updatedAt: new Date() })
            .where(eq(queueTickets.id, id))
            .returning();
        return updated ?? null;
    }

    async insertQueueCallEvent(data: QueueCallEventInsert, tx?: TransactionClient): Promise<void> {
        const executor = tx ?? this.db;
        await executor.insert(queueCallEvents).values(data);
    }
}
