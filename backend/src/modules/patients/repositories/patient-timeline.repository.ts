import { DatabaseType, TransactionClient } from '@/database';
import { clinicalEvolutionAccessGrants, patientClinicalEvolutions, patientTimelineEvents, patientTimelineVisibility, users } from '@/database/schema';
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, or, SQL, sql } from 'drizzle-orm';
import {
    CreatePatientTimelineEventInput,
    PatientTimelineClinicalAccessPolicy,
    PatientTimelineCursor,
    PatientTimelineEvent,
    PatientTimelineEventRow,
    PatientTimelineFilters,
    PatientTimelineFindManyResponse,
    PatientTimelineVisibility,
} from '../types/patient-timeline.types';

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

function buildEvolutionTimelineCondition(policy: PatientTimelineClinicalAccessPolicy, now: Date): SQL | undefined {
    if (policy.evolutionScope === 'all') {
        return eq(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE);
    }

    const grantedCondition = and(
        eq(clinicalEvolutionAccessGrants.granteeUserId, policy.actorId),
        or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, patientClinicalEvolutions.patientId)),
        or(isNull(clinicalEvolutionAccessGrants.expiresAt), gt(clinicalEvolutionAccessGrants.expiresAt, now)),
        or(
            and(eq(clinicalEvolutionAccessGrants.targetType, 'author'), eq(clinicalEvolutionAccessGrants.targetAuthorId, patientClinicalEvolutions.authorId)),
            and(eq(clinicalEvolutionAccessGrants.targetType, 'department'), eq(clinicalEvolutionAccessGrants.targetDepartmentId, patientClinicalEvolutions.departmentId)),
        ),
    );

    const uniqueDepartmentIds = [...new Set(policy.departmentIds)];
    const liveOwnCondition =
        policy.evolutionScope === 'none'
            ? sql`false`
            : policy.evolutionScope === 'department' && uniqueDepartmentIds.length > 0
              ? or(eq(patientClinicalEvolutions.authorId, policy.actorId), inArray(patientClinicalEvolutions.departmentId, uniqueDepartmentIds))!
              : eq(patientClinicalEvolutions.authorId, policy.actorId);

    const liveAllowedCondition = or(liveOwnCondition, grantedCondition)!;

    const fallbackAuthorIds = new Set<string>([...(policy.evolutionScope === 'none' ? [] : [policy.actorId]), ...(policy.grantedAuthorIds ?? [])]);
    const fallbackDepartmentIds = new Set<string>([...(policy.evolutionScope === 'department' ? uniqueDepartmentIds : []), ...(policy.grantedDepartmentIds ?? [])]);

    const deletedBranches: SQL[] = [];
    if (fallbackAuthorIds.size > 0) {
        deletedBranches.push(
            sql`${patientTimelineEvents.metadata}->>'authorId' IN (${sql.join(
                [...fallbackAuthorIds].map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );
    }
    if (fallbackDepartmentIds.size > 0) {
        deletedBranches.push(
            sql`${patientTimelineEvents.metadata}->>'departmentId' IN (${sql.join(
                [...fallbackDepartmentIds].map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );
    }

    if (deletedBranches.length === 0) {
        return and(eq(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE), isNotNull(patientClinicalEvolutions.id), liveAllowedCondition);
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
        clinicalBranches.push(ne(patientTimelineEvents.entityType, CLINICAL_EVOLUTION_ENTITY_TYPE));
    }
    const evolutionBranch = buildEvolutionTimelineCondition(clinicalAccessPolicy, new Date());
    if (evolutionBranch) {
        clinicalBranches.push(evolutionBranch);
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
    return clinicalCondition;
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

        const needsEvolutionJoin = Boolean(clinicalAccessPolicy) && clinicalAccessPolicy?.evolutionScope !== 'all';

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

        const queryWithGrantsJoin =
            needsEvolutionJoin && clinicalAccessPolicy && clinicalAccessPolicy.evolutionScope !== 'all'
                ? queryWithEvolutionJoin.leftJoin(
                      clinicalEvolutionAccessGrants,
                      and(
                          eq(clinicalEvolutionAccessGrants.granteeUserId, clinicalAccessPolicy.actorId),
                          or(isNull(clinicalEvolutionAccessGrants.patientId), eq(clinicalEvolutionAccessGrants.patientId, patientClinicalEvolutions.patientId)),
                          or(
                              and(eq(clinicalEvolutionAccessGrants.targetType, 'author'), eq(clinicalEvolutionAccessGrants.targetAuthorId, patientClinicalEvolutions.authorId)),
                              and(
                                  eq(clinicalEvolutionAccessGrants.targetType, 'department'),
                                  eq(clinicalEvolutionAccessGrants.targetDepartmentId, patientClinicalEvolutions.departmentId),
                              ),
                          ),
                      ),
                  )
                : queryWithEvolutionJoin;

        const rows = await queryWithGrantsJoin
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
