import { DatabaseType, TransactionClient } from '@/database';
import { patientTimelineEvents, patientTimelineVisibility, users } from '@/database/schema';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
    CreatePatientTimelineEventInput,
    PatientTimelineCursor,
    PatientTimelineEvent,
    PatientTimelineEventRow,
    PatientTimelineFilters,
    PatientTimelineFindManyResponse,
    PatientTimelineVisibility,
} from '../types/patient-timeline.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface IPatientTimelineRepository {
    create(data: CreatePatientTimelineEventInput, db?: TransactionClient): Promise<PatientTimelineEvent>;
    findManyByPatient(
        patientId: string,
        allowedVisibilities: readonly PatientTimelineVisibility[],
        limit: number,
        filters?: PatientTimelineFilters,
        cursor?: PatientTimelineCursor,
    ): Promise<PatientTimelineFindManyResponse>;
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
    ): Promise<PatientTimelineFindManyResponse> {
        if (!UUID_REGEX.test(patientId) || allowedVisibilities.length === 0) {
            return { events: [], hasMore: false };
        }

        const uniqueVisibilities = [...new Set(allowedVisibilities)];
        const includesAllVisibilities = patientTimelineVisibility.enumValues.every((value) => uniqueVisibilities.includes(value));

        const conditions = [eq(patientTimelineEvents.patientId, patientId)];

        // Quando todas as visibilidades são permitidas (perfil clínico), omite `visibility IN (...)`
        // para permitir Index Scan ordenado puro em `(patient_id, occurred_at, id)` ou `(patient_id, category, occurred_at, id)`
        if (!includesAllVisibilities) {
            conditions.push(
                uniqueVisibilities.length === 1 ? eq(patientTimelineEvents.visibility, uniqueVisibilities[0]) : inArray(patientTimelineEvents.visibility, uniqueVisibilities),
            );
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
            // Preserva precisão de microssegundos do PostgreSQL via `occurred_at::text` no índice composto
            conditions.push(sql`(${patientTimelineEvents.occurredAt}, ${patientTimelineEvents.id}) < (${cursor.occurredAtRaw}::timestamptz, ${cursor.id}::uuid)`);
        }

        const rows = await this.db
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
            .leftJoin(users, eq(patientTimelineEvents.actorId, users.id))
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
