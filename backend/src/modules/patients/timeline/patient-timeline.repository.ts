import { DatabaseType, TransactionClient } from '@/database';
import { patientClinicalEvolutions, patientTimelineEvents, patientTimelineVisibility, users } from '@/database/schema';
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, SQL, sql } from 'drizzle-orm';
import {
    CreatePatientTimelineEventInput,
    PatientTimelineClinicalAccessPolicy,
    PatientTimelineCursor,
    PatientTimelineEvent,
    PatientTimelineEventRow,
    PatientTimelineFilters,
    PatientTimelineFindManyResponse,
    PatientTimelineVisibility,
} from './patient-timeline.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLINICAL_EVOLUTION_ENTITY_TYPE = 'patient_clinical_evolution';

export interface IPatientTimelineRepository {
    create(data: CreatePatientTimelineEventInput, db?: TransactionClient): Promise<PatientTimelineEvent>;
    findManyByPatient(
        patientId: string,
        allowedVisibilities: readonly PatientTimelineVisibility[],
        limit: number,
        filters?: PatientTimelineFilters,
        cursor?: PatientTimelineCursor,
        clinicalAccessPolicy?: PatientTimelineClinicalAccessPolicy,
    ): Promise<PatientTimelineFindManyResponse>;
}

function buildEvolutionTimelineCondition(policy: PatientTimelineClinicalAccessPolicy): SQL | undefined {
    if (policy.evolutionScope === 'all') {
        return eq(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE);
    }

    const uniqueDepartmentIds = [...new Set(policy.departmentIds)];
    const allowedAuthorIds = new Set<string>([...(policy.evolutionScope !== 'none' ? [policy.actorId] : []), ...(policy.grantedAuthorIds ?? [])]);
    const allowedDepartmentIds = new Set<string>([...(policy.evolutionScope === 'department' ? uniqueDepartmentIds : []), ...(policy.grantedDepartmentIds ?? [])]);

    const liveBranches: SQL[] = [];
    if (allowedAuthorIds.size > 0) {
        liveBranches.push(inArray(patientClinicalEvolutions.authorId, [...allowedAuthorIds]));
    }
    if (allowedDepartmentIds.size > 0) {
        liveBranches.push(inArray(patientClinicalEvolutions.departmentId, [...allowedDepartmentIds]));
    }

    if (liveBranches.length === 0) {
        return undefined;
    }

    const liveAllowedCondition = liveBranches.length === 1 ? liveBranches[0] : or(...liveBranches)!;

    const deletedBranches: SQL[] = [];
    if (allowedAuthorIds.size > 0) {
        deletedBranches.push(
            sql`${patientTimelineEvents.metadata}->>'authorId' IN (${sql.join(
                [...allowedAuthorIds].map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );
    }
    if (allowedDepartmentIds.size > 0) {
        // Resolve o último departmentId conhecido da evolução para evitar vazamento após transferência + exclusão
        deletedBranches.push(
            sql`COALESCE((SELECT e2.metadata->>'departmentId' FROM patient_timeline_events e2 WHERE e2.entity_type = ${CLINICAL_EVOLUTION_ENTITY_TYPE} AND e2.entity_id = ${patientTimelineEvents.entityId} AND e2.metadata ? 'departmentId' ORDER BY e2.occurred_at DESC, e2.id DESC LIMIT 1), ${patientTimelineEvents.metadata}->>'departmentId') IN (${sql.join(
                [...allowedDepartmentIds].map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );
    }

    return and(
        eq(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE),
        or(and(isNotNull(patientClinicalEvolutions.id), liveAllowedCondition), and(isNull(patientClinicalEvolutions.id), or(...deletedBranches)!)),
    );
}

function buildVisibilityCondition(allowedVisibilities: readonly PatientTimelineVisibility[], clinicalAccessPolicy?: PatientTimelineClinicalAccessPolicy): SQL | undefined {
    const uniqueVisibilities = [...new Set(allowedVisibilities)];
    const canSeeAdmin = uniqueVisibilities.includes('administrative');
    const canSeeClinical = uniqueVisibilities.includes('clinical');
    if (!canSeeClinical) {
        return eq(patientTimelineEvents.visibility, 'administrative');
    }
    if (!clinicalAccessPolicy) {
        const includesAllVisibilities = patientTimelineVisibility.enumValues.every((value) => uniqueVisibilities.includes(value));
        if (includesAllVisibilities) {
            return undefined;
        }
        return uniqueVisibilities.length === 1 ? eq(patientTimelineEvents.visibility, uniqueVisibilities[0]) : inArray(patientTimelineEvents.visibility, uniqueVisibilities);
    }
    const clinicalBranches: SQL[] = [];
    if (clinicalAccessPolicy.canViewGeneralClinical) {
        clinicalBranches.push(
            and(
                ne(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE),
                sql`NOT (${patientTimelineEvents.entityType} = 'document_signature_request' AND COALESCE(${patientTimelineEvents.metadata}->>'targetType', '') = 'clinical_evolution')`,
            )!,
        );
    }
    const evolutionBranch = buildEvolutionTimelineCondition(clinicalAccessPolicy);
    if (evolutionBranch) {
        clinicalBranches.push(evolutionBranch);
    }
    if (clinicalAccessPolicy.evolutionScope === 'all') {
        clinicalBranches.push(
            sql`(${patientTimelineEvents.entityType} = 'document_signature_request' AND ${patientTimelineEvents.metadata}->>'targetType' = 'clinical_evolution')`,
        );
    } else if (clinicalAccessPolicy.evolutionScope !== 'none' || (clinicalAccessPolicy.grantedAuthorIds?.length ?? 0) > 0 || (clinicalAccessPolicy.grantedDepartmentIds?.length ?? 0) > 0) {
        const uniqueDepartmentIds = [...new Set(clinicalAccessPolicy.departmentIds)];
        const allowedAuthorIds = [...new Set([...(clinicalAccessPolicy.evolutionScope !== 'none' ? [clinicalAccessPolicy.actorId] : []), ...(clinicalAccessPolicy.grantedAuthorIds ?? [])])];
        const allowedDepartmentIds = [...new Set([...(clinicalAccessPolicy.evolutionScope === 'department' ? uniqueDepartmentIds : []), ...(clinicalAccessPolicy.grantedDepartmentIds ?? [])])];
        const matchParts: SQL[] = [];
        if (allowedAuthorIds.length > 0) {
            matchParts.push(
                sql`pce.author_id IN (${sql.join(
                    allowedAuthorIds.map((id) => sql`${id}`),
                    sql`, `,
                )})`,
            );
        }
        if (allowedDepartmentIds.length > 0) {
            matchParts.push(
                sql`pce.department_id IN (${sql.join(
                    allowedDepartmentIds.map((id) => sql`${id}`),
                    sql`, `,
                )})`,
            );
        }
        if (matchParts.length > 0) {
            clinicalBranches.push(
                sql`(${patientTimelineEvents.entityType} = 'document_signature_request' AND ${patientTimelineEvents.metadata}->>'targetType' = 'clinical_evolution' AND EXISTS (SELECT 1 FROM document_signature_requests dsr INNER JOIN patient_clinical_evolutions pce ON pce.id = dsr.clinical_evolution_id WHERE dsr.id = ${patientTimelineEvents.entityId} AND (${or(...matchParts)})))`,
            );
        }
    }
    const clinicalCondition =
        clinicalBranches.length === 0
            ? undefined
            : clinicalBranches.length === 1
              ? and(eq(patientTimelineEvents.visibility, 'clinical'), clinicalBranches[0])
              : and(eq(patientTimelineEvents.visibility, 'clinical'), or(...clinicalBranches));
    if (canSeeAdmin && clinicalCondition) {
        return or(eq(patientTimelineEvents.visibility, 'administrative'), clinicalCondition);
    }
    if (canSeeAdmin) {
        return eq(patientTimelineEvents.visibility, 'administrative');
    }
    return clinicalCondition ?? sql`false`;
}

export class DrizzlePatientTimelineRepository implements IPatientTimelineRepository {
    constructor(private readonly db: DatabaseType) {}

    async create(data: CreatePatientTimelineEventInput, db?: TransactionClient): Promise<PatientTimelineEvent> {
        const executor = db || this.db;
        const [created] = await executor
            .insert(patientTimelineEvents)
            .values({
                patientId: data.patientId,
                actorId: data.actorId,
                actorName: data.actorName,
                category: data.category,
                visibility: data.visibility,
                action: data.action,
                title: data.title,
                summary: data.summary,
                entityType: data.entityType,
                entityId: data.entityId,
                metadata: data.metadata,
                occurredAt: data.occurredAt,
            })
            .returning();
        return created;
    }

    async findManyByPatient(
        patientId: string,
        allowedVisibilities: readonly PatientTimelineVisibility[],
        limit: number,
        filters?: PatientTimelineFilters,
        cursor?: PatientTimelineCursor,
        clinicalAccessPolicy?: PatientTimelineClinicalAccessPolicy,
    ): Promise<PatientTimelineFindManyResponse> {
        if (!UUID_REGEX.test(patientId) || allowedVisibilities.length === 0) {
            return { events: [], hasMore: false };
        }
        const visibilityCondition = buildVisibilityCondition(allowedVisibilities, clinicalAccessPolicy);
        const conditions: SQL[] = [eq(patientTimelineEvents.patientId, patientId)];
        if (visibilityCondition) {
            conditions.push(visibilityCondition);
        }
        if (filters?.category) {
            conditions.push(eq(patientTimelineEvents.category, filters.category));
        }
        if (filters?.startDate) {
            conditions.push(gte(patientTimelineEvents.occurredAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(patientTimelineEvents.occurredAt, filters.endDate));
        }
        if (cursor) {
            conditions.push(sql`(${patientTimelineEvents.occurredAt}, ${patientTimelineEvents.id}) < (${cursor.occurredAtRaw}::timestamptz, ${cursor.id}::uuid)`);
        }

        const needsEvolutionJoin =
            Boolean(clinicalAccessPolicy) &&
            clinicalAccessPolicy?.evolutionScope !== 'all' &&
            (clinicalAccessPolicy?.evolutionScope !== 'none' ||
                (clinicalAccessPolicy?.grantedAuthorIds?.length ?? 0) > 0 ||
                (clinicalAccessPolicy?.grantedDepartmentIds?.length ?? 0) > 0);

        const baseQuery = this.db
            .select({
                id: patientTimelineEvents.id,
                patientId: patientTimelineEvents.patientId,
                actorId: patientTimelineEvents.actorId,
                actorName: patientTimelineEvents.actorName,
                category: patientTimelineEvents.category,
                visibility: patientTimelineEvents.visibility,
                action: patientTimelineEvents.action,
                title: patientTimelineEvents.title,
                summary: patientTimelineEvents.summary,
                entityType: patientTimelineEvents.entityType,
                entityId: patientTimelineEvents.entityId,
                metadata: patientTimelineEvents.metadata,
                occurredAt: patientTimelineEvents.occurredAt,
                createdAt: patientTimelineEvents.createdAt,
                occurredAtRaw: sql<string>`${patientTimelineEvents.occurredAt}::text`,
                actorFirstName: users.firstName,
                actorLastName: users.lastName,
            })
            .from(patientTimelineEvents)
            .leftJoin(users, eq(patientTimelineEvents.actorId, users.id));

        const queryWithEvolutionJoin = needsEvolutionJoin
            ? baseQuery.leftJoin(
                  patientClinicalEvolutions,
                  and(eq(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE), eq(patientTimelineEvents.entityId, patientClinicalEvolutions.id)),
              )
            : baseQuery;

        const rows = await queryWithEvolutionJoin
            .where(and(...conditions))
            .orderBy(desc(patientTimelineEvents.occurredAt), desc(patientTimelineEvents.id))
            .limit(limit + 1);

        const hasMore = rows.length > limit;
        const sliced = hasMore ? rows.slice(0, limit) : rows;
        const events: PatientTimelineEventRow[] = sliced.map((row) => {
            const liveActorName = [row.actorFirstName, row.actorLastName].filter(Boolean).join(' ').trim();
            const resolvedActorName = liveActorName || row.actorName?.trim() || null;
            return {
                id: row.id,
                patientId: row.patientId,
                category: row.category,
                visibility: row.visibility,
                action: row.action,
                title: row.title,
                summary: row.summary,
                entityType: row.entityType,
                entityId: row.entityId,
                metadata: row.metadata,
                occurredAt: row.occurredAt,
                createdAt: row.createdAt,
                occurredAtRaw: row.occurredAtRaw,
                actor: resolvedActorName ? { id: row.actorId, name: resolvedActorName } : null,
            };
        });
        return { events, hasMore };
    }
}
