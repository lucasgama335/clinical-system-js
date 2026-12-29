import { PERMISSIONS } from '@/common/constants/permissions';
import { maskCpfForList } from '@/common/utils/cpf';
import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { appointments, departments, patients, userDepartments, users } from '@/database/schema';
import { CLINIC_TIMEZONE } from '@/modules/patients/registration/patients.schemas';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, lte, ne, notInArray, or, SQL, sql } from 'drizzle-orm';
import { toClinicIsoDate, toClinicTimeHHmm } from '../schemas/appointments.schemas';
import {
    AppointmentAccessPolicy,
    AppointmentConflictItem,
    AppointmentDetailView,
    AppointmentProfessionalOption,
    AppointmentRecord,
    AppointmentsListFilters,
    AppointmentStatus,
    AppointmentView,
    CreateAppointmentPersistenceInput,
    UpdateAppointmentPersistenceInput,
} from '../types/appointments.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_LIST_RESULTS = 500;
const INACTIVE_CONFLICT_STATUSES: readonly AppointmentStatus[] = ['cancelled', 'no_show', 'waitlist'];

export interface IAppointmentsRepository {
    acquireProfessionalLock(professionalId: string, db: TransactionClient): Promise<void>;
    findMany(accessPolicy: AppointmentAccessPolicy, filters: AppointmentsListFilters): Promise<{ appointments: AppointmentView[]; truncated: boolean }>;
    findNextPendingInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<AppointmentView | null>;
    countByDateInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<string, number>>;
    countByProfessionalInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date): Promise<Record<string, number>>;
    countByStatusInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<AppointmentStatus | 'all', number>>;
    findById(id: string, includeLinkedPatient: boolean): Promise<AppointmentDetailView | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<AppointmentRecord | null>;
    findConflicts(professionalId: string, startsAt: Date, endsAt: Date, excludeId?: string, db?: TransactionClient): Promise<AppointmentConflictItem[]>;
    findInProgressByProfessional(professionalId: string, excludeId?: string, db?: TransactionClient): Promise<AppointmentConflictItem | null>;
    findActiveInProgressViewByProfessional(professionalId: string): Promise<AppointmentView | null>;
    findWaitingQueue(accessPolicy: AppointmentAccessPolicy): Promise<AppointmentView[]>;
    hasInProgressForPatientAndProfessional(patientId: string, professionalId: string): Promise<boolean>;
    listProfessionals(accessPolicy: AppointmentAccessPolicy, actorPermissions: readonly string[]): Promise<AppointmentProfessionalOption[]>;
    create(data: CreateAppointmentPersistenceInput, db?: TransactionClient): Promise<AppointmentRecord>;
    update(id: string, data: UpdateAppointmentPersistenceInput, db?: TransactionClient): Promise<AppointmentRecord | null>;
    delete(id: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

function toAvatarUrl(avatarUploadId: string | null | undefined): string | null {
    return typeof avatarUploadId === 'string' && avatarUploadId.length > 0 ? buildUploadContentUrl(avatarUploadId) : null;
}

function formatPersonName(firstName: string | null | undefined, lastName: string | null | undefined, fallback: string): string {
    const liveName = [firstName, lastName].filter(Boolean).join(' ').trim();
    return liveName || fallback;
}

function getAllowedProfessionalIds(accessPolicy: AppointmentAccessPolicy): string[] {
    const ids = new Set<string>();
    if (accessPolicy.scope === 'own') {
        ids.add(accessPolicy.actorId);
    }
    for (const id of accessPolicy.grantedReadProfessionalIds) {
        ids.add(id);
    }
    for (const id of accessPolicy.grantedManageProfessionalIds) {
        ids.add(id);
    }
    return [...ids];
}

function buildScopeCondition(accessPolicy: AppointmentAccessPolicy): SQL | undefined {
    if (accessPolicy.scope === 'all') {
        return undefined;
    }
    const allowedIds = getAllowedProfessionalIds(accessPolicy);
    if (allowedIds.length === 0) {
        return sql`false`;
    }
    return allowedIds.length === 1 ? eq(appointments.professionalId, allowedIds[0]) : inArray(appointments.professionalId, allowedIds);
}

function mapRowToAppointmentView(row: {
    appointment: AppointmentRecord;
    patientFullName: string | null;
    patientSocialName: string | null;
    patientAvatarUploadId: string | null;
    profFirstName: string | null;
    profLastName: string | null;
    profAvatarUploadId: string | null;
    liveDepartmentName: string | null;
}): AppointmentView {
    const { appointment } = row;
    const resolvedPatientName = (row.patientSocialName ?? '').trim() || (row.patientFullName ?? '').trim() || appointment.patientName;
    const resolvedProfessionalName = formatPersonName(row.profFirstName, row.profLastName, appointment.professionalName);
    const resolvedDepartmentName = row.liveDepartmentName?.trim() || appointment.departmentName?.trim() || null;
    return {
        id: appointment.id,
        patientId: appointment.patientId,
        patientName: resolvedPatientName,
        patientAvatarUrl: toAvatarUrl(row.patientAvatarUploadId),
        professionalId: appointment.professionalId,
        professionalName: resolvedProfessionalName,
        professionalAvatarUrl: toAvatarUrl(row.profAvatarUploadId),
        departmentId: appointment.departmentId,
        departmentName: resolvedDepartmentName,
        date: toClinicIsoDate(appointment.startsAt),
        startTime: toClinicTimeHHmm(appointment.startsAt),
        endTime: toClinicTimeHHmm(appointment.endsAt),
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        type: appointment.type,
        status: appointment.status,
        waitingRoomAt: appointment.waitingRoomAt,
        inProgressAt: appointment.inProgressAt,
        completedAt: appointment.completedAt,
        attendanceDurationSeconds: appointment.attendanceDurationSeconds,
        examDeliveryForecastDate: appointment.examDeliveryForecastDate ?? null,
        notes: appointment.notes,
        createdById: appointment.createdById,
        updatedById: appointment.updatedById,
        createdAt: appointment.createdAt,
        updatedAt: appointment.updatedAt,
    };
}

export class DrizzleAppointmentsRepository implements IAppointmentsRepository {
    constructor(private readonly db: DatabaseType) {}

    async acquireProfessionalLock(professionalId: string, db: TransactionClient): Promise<void> {
        await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${professionalId}, 0))`);
    }

    async findMany(accessPolicy: AppointmentAccessPolicy, filters: AppointmentsListFilters): Promise<{ appointments: AppointmentView[]; truncated: boolean }> {
        const conditions: SQL[] = [gte(appointments.startsAt, filters.startDate), lte(appointments.startsAt, filters.endDate)];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        if (filters.professionalId) {
            conditions.push(eq(appointments.professionalId, filters.professionalId));
        }
        if (filters.departmentId) {
            conditions.push(eq(appointments.departmentId, filters.departmentId));
        }
        if (filters.patientId) {
            conditions.push(eq(appointments.patientId, filters.patientId));
        }
        if (filters.status) {
            conditions.push(eq(appointments.status, filters.status));
        }
        if (filters.type) {
            conditions.push(eq(appointments.type, filters.type));
        }
        if (filters.search && filters.search.trim().length > 0) {
            const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
            const searchCondition = or(
                ilike(appointments.patientName, pattern),
                ilike(appointments.professionalName, pattern),
                ilike(appointments.notes, pattern),
                ilike(patients.fullName, pattern),
                ilike(patients.socialName, pattern),
            );
            if (searchCondition) {
                conditions.push(searchCondition);
            }
        }
        const rows = await this.db
            .select({
                appointment: appointments,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                patientAvatarUploadId: patients.avatarUploadId,
                profFirstName: users.firstName,
                profLastName: users.lastName,
                profAvatarUploadId: users.avatarUploadId,
                liveDepartmentName: departments.name,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(users, eq(appointments.professionalId, users.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(asc(appointments.startsAt), asc(appointments.id))
            .limit(MAX_LIST_RESULTS + 1);
        const truncated = rows.length > MAX_LIST_RESULTS;
        const boundedRows = truncated ? rows.slice(0, MAX_LIST_RESULTS) : rows;
        return {
            appointments: boundedRows.map(mapRowToAppointmentView),
            truncated,
        };
    }

    async findNextPendingInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<AppointmentView | null> {
        const conditions: SQL[] = [gte(appointments.startsAt, startDate), lte(appointments.startsAt, endDate), eq(appointments.status, 'waiting_room')];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        if (professionalId) {
            conditions.push(eq(appointments.professionalId, professionalId));
        }
        const [row] = await this.db
            .select({
                appointment: appointments,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                patientAvatarUploadId: patients.avatarUploadId,
                profFirstName: users.firstName,
                profLastName: users.lastName,
                profAvatarUploadId: users.avatarUploadId,
                liveDepartmentName: departments.name,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(users, eq(appointments.professionalId, users.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(asc(sql`COALESCE(${appointments.waitingRoomAt}, ${appointments.updatedAt})`), asc(appointments.startsAt), asc(appointments.id))
            .limit(1);
        return row ? mapRowToAppointmentView(row) : null;
    }

    async countByDateInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<string, number>> {
        const conditions: SQL[] = [gte(appointments.startsAt, startDate), lte(appointments.startsAt, endDate), ne(appointments.status, 'cancelled')];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        if (professionalId) {
            conditions.push(eq(appointments.professionalId, professionalId));
        }
        const dayExpr = sql<string>`to_char(${appointments.startsAt} AT TIME ZONE ${CLINIC_TIMEZONE}, 'YYYY-MM-DD')`;
        const rows = await this.db
            .select({
                day: dayExpr,
                total: sql<number>`count(*)::int`,
            })
            .from(appointments)
            .where(and(...conditions))
            .groupBy(sql`1`);
        const result: Record<string, number> = {};
        for (const row of rows) {
            result[row.day] = Number(row.total);
        }
        return result;
    }

    async countByProfessionalInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date): Promise<Record<string, number>> {
        const conditions: SQL[] = [gte(appointments.startsAt, startDate), lte(appointments.startsAt, endDate)];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        const rows = await this.db
            .select({
                professionalId: appointments.professionalId,
                total: sql<number>`count(*)::int`,
            })
            .from(appointments)
            .where(and(...conditions))
            .groupBy(appointments.professionalId);
        const result: Record<string, number> = { all: 0 };
        for (const row of rows) {
            const countValue = Number(row.total);
            result.all += countValue;
            if (row.professionalId) {
                result[row.professionalId] = countValue;
            }
        }
        return result;
    }

    async countByStatusInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<AppointmentStatus | 'all', number>> {
        const conditions: SQL[] = [gte(appointments.startsAt, startDate), lte(appointments.startsAt, endDate)];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        if (professionalId) {
            conditions.push(eq(appointments.professionalId, professionalId));
        }
        const rows = await this.db
            .select({
                status: appointments.status,
                total: sql<number>`count(*)::int`,
            })
            .from(appointments)
            .where(and(...conditions))
            .groupBy(appointments.status);
        const result: Record<AppointmentStatus | 'all', number> = {
            all: 0,
            scheduled: 0,
            rescheduled: 0,
            confirmed: 0,
            waiting_room: 0,
            in_progress: 0,
            completed: 0,
            cancelled: 0,
            no_show: 0,
            waitlist: 0,
        };
        for (const row of rows) {
            const countValue = Number(row.total);
            result[row.status] = countValue;
            result.all += countValue;
        }
        return result;
    }

    async findById(id: string, includeLinkedPatient: boolean): Promise<AppointmentDetailView | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [row] = await this.db
            .select({
                appointment: appointments,
                patientIdJoined: patients.id,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                patientPhone: patients.phone,
                patientCpf: patients.cpf,
                patientCoverageType: patients.coverageType,
                patientInsuranceName: patients.insuranceName,
                patientInsurancePlan: patients.insurancePlan,
                patientAdministrativeNotes: patients.administrativeNotes,
                patientAvatarUploadId: patients.avatarUploadId,
                profFirstName: users.firstName,
                profLastName: users.lastName,
                profAvatarUploadId: users.avatarUploadId,
                liveDepartmentName: departments.name,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(users, eq(appointments.professionalId, users.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(eq(appointments.id, id));
        if (!row) {
            return null;
        }
        const baseView = mapRowToAppointmentView(row);
        const linkedPatient =
            includeLinkedPatient && row.patientIdJoined && row.patientFullName && row.patientPhone && row.patientCpf && row.patientCoverageType
                ? {
                      id: row.patientIdJoined,
                      displayName: (row.patientSocialName ?? '').trim() || row.patientFullName.trim(),
                      phone: row.patientPhone,
                      cpf: maskCpfForList(row.patientCpf),
                      coverageType: row.patientCoverageType,
                      insuranceName: row.patientInsuranceName,
                      insurancePlan: row.patientInsurancePlan,
                      administrativeNotes: row.patientAdministrativeNotes,
                      avatarUrl: toAvatarUrl(row.patientAvatarUploadId),
                  }
                : null;
        return {
            ...baseView,
            linkedPatient,
        };
    }

    async findByIdForUpdate(id: string, db: TransactionClient): Promise<AppointmentRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const [row] = await db.select().from(appointments).where(eq(appointments.id, id)).for('update');
        return row ?? null;
    }

    async findConflicts(professionalId: string, startsAt: Date, endsAt: Date, excludeId?: string, db?: TransactionClient): Promise<AppointmentConflictItem[]> {
        if (!UUID_REGEX.test(professionalId)) {
            return [];
        }
        const executor = db || this.db;
        const conditions: SQL[] = [
            eq(appointments.professionalId, professionalId),
            notInArray(appointments.status, [...INACTIVE_CONFLICT_STATUSES]),
            lt(appointments.startsAt, endsAt),
            gt(appointments.endsAt, startsAt),
        ];
        if (excludeId && UUID_REGEX.test(excludeId)) {
            conditions.push(ne(appointments.id, excludeId));
        }
        const rows = await executor
            .select({
                id: appointments.id,
                patientName: appointments.patientName,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                startsAt: appointments.startsAt,
                endsAt: appointments.endsAt,
                type: appointments.type,
                status: appointments.status,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .where(and(...conditions))
            .orderBy(asc(appointments.startsAt))
            .limit(10);
        return rows.map((row) => ({
            id: row.id,
            patientName: (row.patientSocialName ?? '').trim() || (row.patientFullName ?? '').trim() || row.patientName,
            date: toClinicIsoDate(row.startsAt),
            startTime: toClinicTimeHHmm(row.startsAt),
            endTime: toClinicTimeHHmm(row.endsAt),
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            type: row.type,
            status: row.status,
        }));
    }

    async findInProgressByProfessional(professionalId: string, excludeId?: string, db?: TransactionClient): Promise<AppointmentConflictItem | null> {
        if (!UUID_REGEX.test(professionalId)) {
            return null;
        }
        const executor = db || this.db;
        const conditions: SQL[] = [eq(appointments.professionalId, professionalId), eq(appointments.status, 'in_progress')];
        if (excludeId && UUID_REGEX.test(excludeId)) {
            conditions.push(ne(appointments.id, excludeId));
        }
        const [row] = await executor
            .select({
                id: appointments.id,
                patientName: appointments.patientName,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                startsAt: appointments.startsAt,
                endsAt: appointments.endsAt,
                type: appointments.type,
                status: appointments.status,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .where(and(...conditions))
            .limit(1);
        if (!row) {
            return null;
        }
        return {
            id: row.id,
            patientName: (row.patientSocialName ?? '').trim() || (row.patientFullName ?? '').trim() || row.patientName,
            date: toClinicIsoDate(row.startsAt),
            startTime: toClinicTimeHHmm(row.startsAt),
            endTime: toClinicTimeHHmm(row.endsAt),
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            type: row.type,
            status: row.status,
        };
    }

    async hasInProgressForPatientAndProfessional(patientId: string, professionalId: string): Promise<boolean> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(professionalId)) {
            return false;
        }
        const [row] = await this.db
            .select({ id: appointments.id })
            .from(appointments)
            .where(and(eq(appointments.patientId, patientId), eq(appointments.professionalId, professionalId), eq(appointments.status, 'in_progress')))
            .limit(1);
        return Boolean(row);
    }

    async findActiveInProgressViewByProfessional(professionalId: string): Promise<AppointmentView | null> {
        if (!UUID_REGEX.test(professionalId)) {
            return null;
        }
        const [row] = await this.db
            .select({
                appointment: appointments,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                patientAvatarUploadId: patients.avatarUploadId,
                profFirstName: users.firstName,
                profLastName: users.lastName,
                profAvatarUploadId: users.avatarUploadId,
                liveDepartmentName: departments.name,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(users, eq(appointments.professionalId, users.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(and(eq(appointments.professionalId, professionalId), eq(appointments.status, 'in_progress')))
            .orderBy(desc(appointments.inProgressAt), desc(appointments.updatedAt))
            .limit(1);
        return row ? mapRowToAppointmentView(row) : null;
    }

    async findWaitingQueue(accessPolicy: AppointmentAccessPolicy): Promise<AppointmentView[]> {
        const conditions: SQL[] = [eq(appointments.status, 'waiting_room')];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        const rows = await this.db
            .select({
                appointment: appointments,
                patientFullName: patients.fullName,
                patientSocialName: patients.socialName,
                patientAvatarUploadId: patients.avatarUploadId,
                profFirstName: users.firstName,
                profLastName: users.lastName,
                profAvatarUploadId: users.avatarUploadId,
                liveDepartmentName: departments.name,
            })
            .from(appointments)
            .leftJoin(patients, eq(appointments.patientId, patients.id))
            .leftJoin(users, eq(appointments.professionalId, users.id))
            .leftJoin(departments, eq(appointments.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(asc(sql`COALESCE(${appointments.waitingRoomAt}, ${appointments.updatedAt})`), asc(appointments.startsAt), asc(appointments.id))
            .limit(100);
        return rows.map(mapRowToAppointmentView);
    }

    async listProfessionals(accessPolicy: AppointmentAccessPolicy, actorPermissions: readonly string[]): Promise<AppointmentProfessionalOption[]> {
        const conditions: SQL[] = [eq(users.isActive, true)];
        if (accessPolicy.scope !== 'all') {
            const allowedIds = getAllowedProfessionalIds(accessPolicy);
            if (allowedIds.length === 0) {
                return [];
            }
            conditions.push(inArray(users.id, allowedIds));
        }
        const rows = await this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                avatarUploadId: users.avatarUploadId,
                departmentName: departments.name,
            })
            .from(users)
            .leftJoin(userDepartments, eq(users.id, userDepartments.userId))
            .leftJoin(departments, eq(userDepartments.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(asc(users.firstName), asc(users.lastName))
            .limit(500);
        const manageGrantSet = new Set(accessPolicy.grantedManageProfessionalIds);
        const byId = new Map<string, { id: string; name: string; avatarUploadId: string | null; departments: string[] }>();
        for (const row of rows) {
            const existing = byId.get(row.id);
            if (!existing) {
                byId.set(row.id, {
                    id: row.id,
                    name: `${row.firstName} ${row.lastName}`.trim(),
                    avatarUploadId: row.avatarUploadId ?? null,
                    departments: row.departmentName ? [row.departmentName] : [],
                });
            } else if (row.departmentName && !existing.departments.includes(row.departmentName)) {
                existing.departments.push(row.departmentName);
            }
        }
        const isAdmin = actorPermissions.includes(PERMISSIONS.ALL);
        const isAllScope = accessPolicy.scope === 'all';
        const canCreatePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_CREATE);
        const canUpdatePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_UPDATE);
        const canDeletePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_DELETE);
        return Array.from(byId.values())
            .map((item) => {
                const isSelf = item.id === accessPolicy.actorId;
                const hasManageGrant = manageGrantSet.has(item.id);
                const canCreate = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canCreatePerm);
                const canUpdate = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canUpdatePerm);
                const canDelete = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canDeletePerm);
                const accessLevel = canCreate || canUpdate || canDelete ? ('manage' as const) : ('read' as const);
                return {
                    id: item.id,
                    name: item.name,
                    subtitle: item.departments.length > 0 ? item.departments.slice(0, 2).join(', ') : null,
                    avatarUrl: toAvatarUrl(item.avatarUploadId),
                    accessLevel,
                    canCreate,
                    canUpdate,
                    canDelete,
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    async create(data: CreateAppointmentPersistenceInput, db?: TransactionClient): Promise<AppointmentRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(appointments).values(data).returning();
        return created;
    }

    async update(id: string, data: UpdateAppointmentPersistenceInput, db?: TransactionClient): Promise<AppointmentRecord | null> {
        if (!UUID_REGEX.test(id)) {
            return null;
        }
        const executor = db || this.db;
        const [updated] = await executor
            .update(appointments)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${appointments.updatedAt} + interval '1 millisecond')` })
            .where(eq(appointments.id, id))
            .returning();
        return updated ?? null;
    }

    async delete(id: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor.delete(appointments).where(eq(appointments.id, id)).returning({ id: appointments.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
