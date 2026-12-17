import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { IPatientAnthropometryRepository } from '../../anthropometry/patient-anthropometry.repository';
import {
    CreatePatientAnthropometryPersistenceInput,
    PatientAnthropometryRecord,
    PatientAnthropometryView,
    UpdatePatientAnthropometryPersistenceInput,
} from '../../anthropometry/patient-anthropometry.types';

function toView(record: PatientAnthropometryRecord): PatientAnthropometryView {
    return {
        id: record.id,
        patientId: record.patientId,
        title: record.title,
        recordedAt: record.recordedAt,
        measurements: record.measurements,
        notes: record.notes,
        createdBy:
            record.createdById || record.createdByName
                ? {
                      id: record.createdById,
                      name: record.createdByName ?? 'Profissional da equipe',
                  }
                : null,
        updatedBy:
            record.updatedById || record.updatedByName
                ? {
                      id: record.updatedById,
                      name: record.updatedByName ?? 'Profissional da equipe',
                  }
                : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

export class InMemoryPatientAnthropometryRepository implements IPatientAnthropometryRepository {
    public items: PatientAnthropometryRecord[] = [];

    async findManyByPatientId(patientId: string): Promise<PatientAnthropometryView[]> {
        return this.items
            .filter((item) => item.patientId === patientId)
            .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime() || b.id.localeCompare(a.id))
            .map(toView);
    }

    async findById(patientId: string, assessmentId: string): Promise<PatientAnthropometryView | null> {
        const found = this.items.find((item) => item.id === assessmentId && item.patientId === patientId);
        return found ? toView(found) : null;
    }

    async findRecordByIdForUpdate(patientId: string, assessmentId: string): Promise<PatientAnthropometryRecord | null> {
        const found = this.items.find((item) => item.id === assessmentId && item.patientId === patientId);
        return found ? { ...found } : null;
    }

    async create(data: CreatePatientAnthropometryPersistenceInput): Promise<PatientAnthropometryRecord> {
        const now = new Date();
        const record: PatientAnthropometryRecord = {
            id: randomUUID(),
            patientId: data.patientId,
            title: data.title,
            recordedAt: data.recordedAt,
            measurements: data.measurements,
            notes: data.notes,
            createdById: data.createdById,
            createdByName: data.createdByName,
            updatedById: data.updatedById,
            updatedByName: data.updatedByName,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(record);
        return { ...record };
    }

    async update(id: string, patientId: string, data: UpdatePatientAnthropometryPersistenceInput): Promise<PatientAnthropometryRecord | null> {
        const index = this.items.findIndex((item) => item.id === id && item.patientId === patientId);
        if (index === -1) return null;
        const current = this.items[index];
        const updated: PatientAnthropometryRecord = {
            ...current,
            title: data.title,
            recordedAt: data.recordedAt,
            measurements: data.measurements,
            notes: data.notes,
            updatedById: data.updatedById,
            updatedByName: data.updatedByName,
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        };
        this.items[index] = updated;
        return { ...updated };
    }

    async delete(id: string, patientId: string): Promise<boolean> {
        const index = this.items.findIndex((item) => item.id === id && item.patientId === patientId);
        if (index === -1) return false;
        this.items.splice(index, 1);
        return true;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn({} as TransactionClient);
    }
}
