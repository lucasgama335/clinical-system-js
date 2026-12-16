import { AppError } from '@/common/exceptions/AppError';
import { getRequestContext } from '@/common/http/request-context';
import { sanitizeBody } from '@/common/utils/sanitize-body';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { resolveEvolutionVisibilityScope } from './patient-clinical-evolutions.service';
import { IPatientViewDedupeCache } from './patients.service';
import { IPatientClinicalEvolutionGrantsRepository } from './repositories/patient-clinical-evolution-grants.repository';
import { IPatientTimelineRepository } from './repositories/patient-timeline.repository';
import { IPatientsRepository } from './repositories/patients.repository';
import {
    CursorPaginatedPatientTimelineResponse,
    PatientTimelineClinicalAccessPolicy,
    PatientTimelineCursor,
    PatientTimelineEventItem,
    PatientTimelineFilters,
    PatientTimelineVisibility,
    RecordPatientTimelineEventInput,
} from './types/patient-timeline.types';
import { decodePatientTimelineCursor, encodePatientTimelineCursor } from './utils/patient-timeline-cursor';

const CLINICAL_VIEW_PERMISSION = 'medical-records:show';
const PATIENT_VIEW_DEDUPE_TTL_SECONDS = 30;
const MAX_ACTOR_NAME_LENGTH = 200;
const MAX_TITLE_LENGTH = 180;
const MAX_SUMMARY_LENGTH = 500;

export interface IPatientTimelineRecorder {
    record(input: RecordPatientTimelineEventInput, tx?: TransactionClient): Promise<void>;
}

export const noopPatientTimelineRecorder: IPatientTimelineRecorder = {
    async record(): Promise<void> {},
};

function truncate(value: string, maxLength: number): string {
    const trimmed = value.trim();
    return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 3)}...` : trimmed;
}

function sanitizeMetadata(metadata?: Record<string, unknown>): Record<string, unknown> | null {
    if (!metadata || Object.keys(metadata).length === 0) {
        return null;
    }
    return sanitizeBody(metadata) as Record<string, unknown>;
}

export class PatientTimelineService implements IPatientTimelineRecorder {
    constructor(
        private readonly patientTimelineRepository: IPatientTimelineRepository,
        private readonly patientsRepository: IPatientsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly usersRepository?: Pick<IUsersRepository, 'findById'>,
        private readonly userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId'>,
        private readonly grantsRepository?: Pick<IPatientClinicalEvolutionGrantsRepository, 'findActiveAuthorAndDepartmentIds'>,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    private async resolveActorName(actorId: string | null, explicitActorName?: string | null, tx?: TransactionClient): Promise<string | null> {
        if (explicitActorName !== undefined) {
            const trimmed = explicitActorName?.trim();
            return trimmed ? truncate(trimmed, MAX_ACTOR_NAME_LENGTH) : null;
        }
        if (!actorId || !this.usersRepository) {
            return null;
        }
        const actor = await this.usersRepository.findById(actorId, tx);
        if (!actor) {
            return null;
        }
        const fullName = [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim();
        return fullName ? truncate(fullName, MAX_ACTOR_NAME_LENGTH) : null;
    }

    async record(input: RecordPatientTimelineEventInput, tx?: TransactionClient): Promise<void> {
        const ctx = getRequestContext();
        const resolvedActorId = input.actorId !== undefined ? input.actorId : (ctx?.actorId ?? null);
        const resolvedActorName = await this.resolveActorName(resolvedActorId, input.actorName, tx);
        const resolvedVisibility: PatientTimelineVisibility = input.category === 'clinical' ? 'clinical' : input.visibility;
        await this.patientTimelineRepository.create(
            {
                patientId: input.patientId,
                actorId: resolvedActorId,
                actorName: resolvedActorName,
                category: input.category,
                visibility: resolvedVisibility,
                action: input.action,
                title: truncate(input.title, MAX_TITLE_LENGTH),
                summary: input.summary ? truncate(input.summary, MAX_SUMMARY_LENGTH) : null,
                entityType: input.entityType,
                entityId: input.entityId ?? null,
                metadata: sanitizeMetadata(input.metadata),
                occurredAt: input.occurredAt ?? new Date(),
            },
            tx,
        );
    }

    async listByPatient(patientId: string, actorId: string, limit: number, filters?: PatientTimelineFilters, cursor?: string): Promise<CursorPaginatedPatientTimelineResponse> {
        this.assertActorId(actorId);
        let decodedCursor: PatientTimelineCursor | undefined;
        if (cursor !== undefined) {
            const parsed = decodePatientTimelineCursor(cursor);
            if (!parsed) {
                throw new AppError('Cursor de paginação inválido.', 400);
            }
            decodedCursor = parsed;
        }
        const patient = await this.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canViewGeneralClinical = actorPermissions.includes('*') || actorPermissions.includes(CLINICAL_VIEW_PERMISSION);
        const evolutionScope = resolveEvolutionVisibilityScope(actorPermissions) ?? 'none';

        const granted =
            evolutionScope !== 'all' && this.grantsRepository
                ? await this.grantsRepository.findActiveAuthorAndDepartmentIds({ granteeUserId: actorId, patientId: patient.id })
                : { authorIds: [], departmentIds: [] };
        const hasActiveGrants = granted.authorIds.length > 0 || granted.departmentIds.length > 0;

        const canViewClinical = canViewGeneralClinical || evolutionScope !== 'none' || hasActiveGrants;
        if (!canViewClinical && filters?.category === 'clinical') {
            return {
                events: [],
                meta: {
                    limit,
                    hasMore: false,
                    nextCursor: null,
                    canViewClinical: false,
                },
            };
        }
        const auditAction = canViewClinical ? AUDIT_ACTIONS.PATIENT_CLINICAL_TIMELINE_VIEWED : AUDIT_ACTIONS.PATIENT_VIEWED;
        const dedupeKey = canViewClinical ? `audit:patient-clinical-viewed:${actorId}:${patient.id}` : `audit:patient-timeline-viewed:${actorId}:${patient.id}`;
        let shouldRecordAudit = true;
        if (this.viewDedupeCache) {
            try {
                const acquired = await this.viewDedupeCache.set(dedupeKey, '1', 'EX', PATIENT_VIEW_DEDUPE_TTL_SECONDS, 'NX');
                shouldRecordAudit = acquired === 'OK';
            } catch {
                shouldRecordAudit = true;
            }
        }
        if (shouldRecordAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: auditAction,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });
        }
        const allowedVisibilities: PatientTimelineVisibility[] = canViewClinical ? ['administrative', 'clinical'] : ['administrative'];
        const departmentIds = evolutionScope === 'department' && this.userDepartmentsRepository ? await this.userDepartmentsRepository.getDepartmentsIdsByUserId(actorId) : [];
        const clinicalAccessPolicy: PatientTimelineClinicalAccessPolicy | undefined = canViewClinical
            ? {
                  canViewGeneralClinical,
                  evolutionScope,
                  actorId,
                  departmentIds,
                  grantedAuthorIds: granted.authorIds,
                  grantedDepartmentIds: granted.departmentIds,
              }
            : undefined;
        const { events: rows, hasMore } = await this.patientTimelineRepository.findManyByPatient(
            patientId,
            allowedVisibilities,
            limit,
            filters,
            decodedCursor,
            clinicalAccessPolicy,
        );
        const lastRow = rows.at(-1);
        const nextCursor =
            hasMore && lastRow
                ? encodePatientTimelineCursor({
                      occurredAt: lastRow.occurredAt,
                      occurredAtRaw: lastRow.occurredAtRaw ?? lastRow.occurredAt.toISOString(),
                      id: lastRow.id,
                  })
                : null;
        const events: PatientTimelineEventItem[] = rows.map(({ occurredAtRaw: _raw, ...event }) => event);
        return {
            events,
            meta: {
                limit,
                hasMore,
                nextCursor,
                canViewClinical,
            },
        };
    }
}
