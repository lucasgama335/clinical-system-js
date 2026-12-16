import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import { IPatientTimelineRepository } from '../../repositories/patient-timeline.repository';
import {
    CreatePatientTimelineEventInput,
    PatientTimelineActor,
    PatientTimelineCursor,
    PatientTimelineEvent,
    PatientTimelineEventRow,
    PatientTimelineFilters,
    PatientTimelineFindManyResponse,
    PatientTimelineVisibility,
} from '../../types/patient-timeline.types';

export interface StoredTimelineEvent extends PatientTimelineEvent {
    occurredAtRaw?: string;
}

export class InMemoryPatientTimelineRepository implements IPatientTimelineRepository {
    public items: StoredTimelineEvent[] = [];
    public actorsById = new Map<string, PatientTimelineActor>();

    async create(data: CreatePatientTimelineEventInput, _db?: TransactionClient): Promise<PatientTimelineEvent> {
        const record: StoredTimelineEvent = {
            id: crypto.randomUUID(),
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
            createdAt: new Date(),
        };

        this.items.push(record);
        return { ...record };
    }

    async findManyByPatient(
        patientId: string,
        allowedVisibilities: readonly PatientTimelineVisibility[],
        limit: number,
        filters?: PatientTimelineFilters,
        cursor?: PatientTimelineCursor,
    ): Promise<PatientTimelineFindManyResponse> {
        if (allowedVisibilities.length === 0) {
            return { events: [], hasMore: false };
        }

        const visibilitySet = new Set(allowedVisibilities);
        let filtered = this.items.filter((item) => item.patientId === patientId && visibilitySet.has(item.visibility));

        if (filters?.category) {
            filtered = filtered.filter((item) => item.category === filters.category);
        }

        if (filters?.startDate) {
            filtered = filtered.filter((item) => item.occurredAt >= filters.startDate!);
        }

        if (filters?.endDate) {
            filtered = filtered.filter((item) => item.occurredAt <= filters.endDate!);
        }

        if (cursor) {
            const cursorMs = cursor.occurredAt.getTime();
            filtered = filtered.filter((item) => {
                const itemMs = item.occurredAt.getTime();
                if (itemMs < cursorMs) return true;
                if (itemMs > cursorMs) return false;
                if (item.occurredAtRaw && cursor.occurredAtRaw && item.occurredAtRaw !== cursor.occurredAtRaw) {
                    return item.occurredAtRaw.localeCompare(cursor.occurredAtRaw) < 0;
                }
                return item.id.localeCompare(cursor.id) < 0;
            });
        }

        filtered.sort((a, b) => {
            const timeDiff = b.occurredAt.getTime() - a.occurredAt.getTime();
            if (timeDiff !== 0) return timeDiff;
            if (a.occurredAtRaw && b.occurredAtRaw && a.occurredAtRaw !== b.occurredAtRaw) {
                return b.occurredAtRaw.localeCompare(a.occurredAtRaw);
            }
            return b.id.localeCompare(a.id);
        });

        const hasMore = filtered.length > limit;
        const sliced = hasMore ? filtered.slice(0, limit) : filtered;

        const events: PatientTimelineEventRow[] = sliced.map((item) => {
            const liveActor = item.actorId ? this.actorsById.get(item.actorId) : undefined;
            const resolvedActorName = liveActor?.name ?? item.actorName?.trim() ?? null;

            return {
                id: item.id,
                patientId: item.patientId,
                category: item.category,
                visibility: item.visibility,
                action: item.action,
                title: item.title,
                summary: item.summary,
                entityType: item.entityType,
                entityId: item.entityId,
                metadata: item.metadata,
                occurredAt: item.occurredAt,
                createdAt: item.createdAt,
                ...(item.occurredAtRaw ? { occurredAtRaw: item.occurredAtRaw } : {}),
                actor: resolvedActorName ? { id: item.actorId, name: resolvedActorName } : null,
            };
        });

        return { events, hasMore };
    }
}
