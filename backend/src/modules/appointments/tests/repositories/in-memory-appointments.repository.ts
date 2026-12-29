import { PERMISSIONS } from '@/common/constants/permissions';
import { maskCpfForList } from '@/common/utils/cpf';
import { TransactionClient } from '@/database';
import { Patient } from '@/modules/patients/registration/patients.types';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { randomUUID } from 'node:crypto';
import { canReadAppointment } from '../../appointments-access-policy';
import { IAppointmentsRepository } from '../../repositories/appointments.repository';
import { toClinicIsoDate, toClinicTimeHHmm } from '../../schemas/appointments.schemas';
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
} from '../../types/appointments.types';

const INACTIVE_CONFLICT_STATUSES: readonly AppointmentStatus[] = ['cancelled', 'no_show', 'waitlist'];

export interface InMemoryAppointmentProfessional {
    id: string;
    firstName: string;
    lastName: string;
    isActive: boolean;
    avatarUploadId?: string | null;
    departments?: string[];
}

function toAvatarUrl(avatarUploadId: string | null | undefined): string | null {
    return typeof avatarUploadId === 'string' && avatarUploadId.length > 0 ? buildUploadContentUrl(avatarUploadId) : null;
}

export class InMemoryAppointmentsRepository implements IAppointmentsRepository {
    public items: AppointmentRecord[] = [];
    public patientsMap = new Map<string, Patient>();
    public professionalsMap = new Map<string, InMemoryAppointmentProfessional>();

    private toView(record: AppointmentRecord): AppointmentView {
        const patient = record.patientId ? this.patientsMap.get(record.patientId) : undefined;
        const prof = record.professionalId ? this.professionalsMap.get(record.professionalId) : undefined;
        const resolvedPatientName = patient ? (patient.socialName ?? '').trim() || patient.fullName.trim() : record.patientName;
        const resolvedProfName = prof ? `${prof.firstName} ${prof.lastName}`.trim() : record.professionalName;

        return {
            id: record.id,
            patientId: record.patientId,
            patientName: resolvedPatientName,
            patientAvatarUrl: toAvatarUrl(patient?.avatarUploadId),
            professionalId: record.professionalId,
            professionalName: resolvedProfName,
            professionalAvatarUrl: toAvatarUrl(prof?.avatarUploadId),
            departmentId: record.departmentId,
            departmentName: record.departmentName,
            date: toClinicIsoDate(record.startsAt),
            startTime: toClinicTimeHHmm(record.startsAt),
            endTime: toClinicTimeHHmm(record.endsAt),
            startsAt: record.startsAt,
            endsAt: record.endsAt,
            type: record.type,
            status: record.status,
            waitingRoomAt: record.waitingRoomAt,
            inProgressAt: record.inProgressAt,
            completedAt: record.completedAt,
            attendanceDurationSeconds: record.attendanceDurationSeconds,
            examDeliveryForecastDate: record.examDeliveryForecastDate ?? null,
            notes: record.notes,
            createdById: record.createdById,
            updatedById: record.updatedById,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
        };
    }

    private toConflictItem(record: AppointmentRecord): AppointmentConflictItem {
        const view = this.toView(record);
        return {
            id: view.id,
            patientName: view.patientName,
            date: view.date,
            startTime: view.startTime,
            endTime: view.endTime,
            startsAt: view.startsAt,
            endsAt: view.endsAt,
            type: view.type,
            status: view.status,
        };
    }

    async acquireProfessionalLock(_professionalId: string, _db: TransactionClient): Promise<void> {}

    async findMany(accessPolicy: AppointmentAccessPolicy, filters: AppointmentsListFilters): Promise<{ appointments: AppointmentView[]; truncated: boolean }> {
        let filtered = this.items.filter(
            (item) => canReadAppointment(item, accessPolicy) && item.startsAt.getTime() >= filters.startDate.getTime() && item.startsAt.getTime() <= filters.endDate.getTime(),
        );

        if (filters.professionalId) {
            filtered = filtered.filter((item) => item.professionalId === filters.professionalId);
        }
        if (filters.departmentId) {
            filtered = filtered.filter((item) => item.departmentId === filters.departmentId);
        }
        if (filters.patientId) {
            filtered = filtered.filter((item) => item.patientId === filters.patientId);
        }
        if (filters.status) {
            filtered = filtered.filter((item) => item.status === filters.status);
        }
        if (filters.type) {
            filtered = filtered.filter((item) => item.type === filters.type);
        }
        if (filters.search?.trim()) {
            const term = filters.search.trim().toLowerCase();
            filtered = filtered.filter((item) => {
                const view = this.toView(item);
                return view.patientName.toLowerCase().includes(term) || view.professionalName.toLowerCase().includes(term) || (view.notes ?? '').toLowerCase().includes(term);
            });
        }

        filtered.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
        const truncated = filtered.length > 500;
        const bounded = truncated ? filtered.slice(0, 500) : filtered;
        return {
            appointments: bounded.map((item) => this.toView(item)),
            truncated,
        };
    }

    async findNextPendingInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<AppointmentView | null> {
        const candidates = this.items
            .filter(
                (item) =>
                    canReadAppointment(item, accessPolicy) &&
                    item.startsAt.getTime() >= startDate.getTime() &&
                    item.startsAt.getTime() <= endDate.getTime() &&
                    item.status === 'waiting_room' &&
                    (!professionalId || item.professionalId === professionalId),
            )
            .sort((a, b) => {
                const aWait = (a.waitingRoomAt ?? a.updatedAt).getTime();
                const bWait = (b.waitingRoomAt ?? b.updatedAt).getTime();
                return aWait - bWait || a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id);
            });

        return candidates[0] ? this.toView(candidates[0]) : null;
    }

    async countByDateInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<string, number>> {
        const counts: Record<string, number> = {};
        for (const item of this.items) {
            if (
                !canReadAppointment(item, accessPolicy) ||
                item.startsAt.getTime() < startDate.getTime() ||
                item.startsAt.getTime() > endDate.getTime() ||
                item.status === 'cancelled' ||
                (professionalId && item.professionalId !== professionalId)
            ) {
                continue;
            }
            const day = toClinicIsoDate(item.startsAt);
            counts[day] = (counts[day] ?? 0) + 1;
        }
        return counts;
    }

    async countByProfessionalInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date): Promise<Record<string, number>> {
        const counts: Record<string, number> = { all: 0 };
        for (const item of this.items) {
            if (!canReadAppointment(item, accessPolicy) || item.startsAt.getTime() < startDate.getTime() || item.startsAt.getTime() > endDate.getTime()) {
                continue;
            }
            counts.all += 1;
            if (item.professionalId) {
                counts[item.professionalId] = (counts[item.professionalId] ?? 0) + 1;
            }
        }
        return counts;
    }

    async countByStatusInRange(accessPolicy: AppointmentAccessPolicy, startDate: Date, endDate: Date, professionalId?: string): Promise<Record<AppointmentStatus | 'all', number>> {
        const counts: Record<AppointmentStatus | 'all', number> = {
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
        for (const item of this.items) {
            if (
                !canReadAppointment(item, accessPolicy) ||
                item.startsAt.getTime() < startDate.getTime() ||
                item.startsAt.getTime() > endDate.getTime() ||
                (professionalId && item.professionalId !== professionalId)
            ) {
                continue;
            }
            counts[item.status] += 1;
            counts.all += 1;
        }
        return counts;
    }

    async findById(id: string, includeLinkedPatient: boolean): Promise<AppointmentDetailView | null> {
        const record = this.items.find((item) => item.id === id);
        if (!record) {
            return null;
        }
        const view = this.toView(record);
        const patient = includeLinkedPatient && record.patientId ? this.patientsMap.get(record.patientId) : undefined;
        return {
            ...view,
            linkedPatient: patient
                ? {
                      id: patient.id,
                      displayName: (patient.socialName ?? '').trim() || patient.fullName.trim(),
                      phone: patient.phone,
                      cpf: maskCpfForList(patient.cpf),
                      coverageType: patient.coverageType,
                      insuranceName: patient.insuranceName,
                      insurancePlan: patient.insurancePlan,
                      administrativeNotes: patient.administrativeNotes,
                      avatarUrl: toAvatarUrl(patient.avatarUploadId),
                  }
                : null,
        };
    }

    async findByIdForUpdate(id: string, _db: TransactionClient): Promise<AppointmentRecord | null> {
        return this.items.find((item) => item.id === id) ?? null;
    }

    async findConflicts(professionalId: string, startsAt: Date, endsAt: Date, excludeId?: string): Promise<AppointmentConflictItem[]> {
        return this.items
            .filter(
                (item) =>
                    item.professionalId === professionalId &&
                    !INACTIVE_CONFLICT_STATUSES.includes(item.status) &&
                    item.startsAt.getTime() < endsAt.getTime() &&
                    item.endsAt.getTime() > startsAt.getTime() &&
                    (!excludeId || item.id !== excludeId),
            )
            .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
            .map((item) => this.toConflictItem(item));
    }

    async findInProgressByProfessional(professionalId: string, excludeId?: string): Promise<AppointmentConflictItem | null> {
        const found = this.items.find((item) => item.professionalId === professionalId && item.status === 'in_progress' && (!excludeId || item.id !== excludeId));
        return found ? this.toConflictItem(found) : null;
    }

    async findActiveInProgressViewByProfessional(professionalId: string): Promise<AppointmentView | null> {
        const matches = this.items
            .filter((item) => item.professionalId === professionalId && item.status === 'in_progress')
            .sort((a, b) => (b.inProgressAt ?? b.updatedAt).getTime() - (a.inProgressAt ?? a.updatedAt).getTime());
        return matches[0] ? this.toView(matches[0]) : null;
    }

    async findWaitingQueue(accessPolicy: AppointmentAccessPolicy): Promise<AppointmentView[]> {
        return this.items
            .filter((item) => item.status === 'waiting_room' && canReadAppointment(item, accessPolicy))
            .sort((a, b) => {
                const aWait = (a.waitingRoomAt ?? a.updatedAt).getTime();
                const bWait = (b.waitingRoomAt ?? b.updatedAt).getTime();
                return aWait - bWait || a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id);
            })
            .slice(0, 100)
            .map((item) => this.toView(item));
    }

    async hasInProgressForPatientAndProfessional(patientId: string, professionalId: string): Promise<boolean> {
        return this.items.some((item) => item.patientId === patientId && item.professionalId === professionalId && item.status === 'in_progress');
    }

    async listProfessionals(accessPolicy: AppointmentAccessPolicy, actorPermissions: readonly string[]): Promise<AppointmentProfessionalOption[]> {
        const allowedIds = new Set<string>();
        if (accessPolicy.scope === 'own') allowedIds.add(accessPolicy.actorId);
        for (const id of accessPolicy.grantedReadProfessionalIds) allowedIds.add(id);
        for (const id of accessPolicy.grantedManageProfessionalIds) allowedIds.add(id);

        const manageSet = new Set(accessPolicy.grantedManageProfessionalIds);
        const isAdmin = actorPermissions.includes(PERMISSIONS.ALL);
        const isAllScope = accessPolicy.scope === 'all';
        const canCreatePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_CREATE);
        const canUpdatePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_UPDATE);
        const canDeletePerm = actorPermissions.includes(PERMISSIONS.APPOINTMENTS_DELETE);

        return Array.from(this.professionalsMap.values())
            .filter((prof) => prof.isActive && (isAllScope || allowedIds.has(prof.id)))
            .map((prof) => {
                const isSelf = prof.id === accessPolicy.actorId;
                const hasManageGrant = manageSet.has(prof.id);
                const canCreate = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canCreatePerm);
                const canUpdate = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canUpdatePerm);
                const canDelete = isAdmin || hasManageGrant || ((isAllScope || isSelf) && canDeletePerm);
                return {
                    id: prof.id,
                    name: `${prof.firstName} ${prof.lastName}`.trim(),
                    subtitle: prof.departments && prof.departments.length > 0 ? prof.departments.slice(0, 2).join(', ') : null,
                    avatarUrl: toAvatarUrl(prof.avatarUploadId),
                    accessLevel: canCreate || canUpdate || canDelete ? ('manage' as const) : ('read' as const),
                    canCreate,
                    canUpdate,
                    canDelete,
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    async create(data: CreateAppointmentPersistenceInput): Promise<AppointmentRecord> {
        const now = new Date();
        const record: AppointmentRecord = {
            id: randomUUID(),
            ...data,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(record);
        return record;
    }

    async update(id: string, data: UpdateAppointmentPersistenceInput): Promise<AppointmentRecord | null> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) {
            return null;
        }
        const current = this.items[index];
        const nextUpdatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        const updated: AppointmentRecord = {
            ...current,
            ...data,
            updatedAt: nextUpdatedAt,
        };
        this.items[index] = updated;
        return updated;
    }

    async delete(id: string): Promise<boolean> {
        const index = this.items.findIndex((item) => item.id === id);
        if (index === -1) {
            return false;
        }
        this.items.splice(index, 1);
        return true;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
