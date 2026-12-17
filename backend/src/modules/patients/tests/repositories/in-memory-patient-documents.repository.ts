import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { createEmptyCountsByType, IPatientDocumentsRepository } from '../../documents/patient-documents.repository';
import {
    CreatePatientDocumentPersistenceInput,
    PatientDocumentCountsByType,
    PatientDocumentItem,
    PatientDocumentRecord,
    PatientDocumentsListFilters,
    UpdatePatientDocumentPersistenceInput,
} from '../../documents/patient-documents.types';

function toItem(record: PatientDocumentRecord): PatientDocumentItem {
    return {
        id: record.id,
        patientId: record.patientId,
        type: record.type,
        title: record.title,
        issuedAt: record.issuedAt,
        professional: {
            id: record.professionalId,
            name: record.professionalName,
            council: record.professionalCouncil,
        },
        department:
            record.departmentId || record.departmentName
                ? {
                      id: record.departmentId,
                      name: record.departmentName,
                  }
                : null,
        payload: record.payload,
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

export class InMemoryPatientDocumentsRepository implements IPatientDocumentsRepository {
    public items: PatientDocumentRecord[] = [];

    async findMany(patientId: string, filters: PatientDocumentsListFilters): Promise<PatientDocumentItem[]> {
        let filtered = this.items.filter((item) => item.patientId === patientId);
        if (filters.type) {
            filtered = filtered.filter((item) => item.type === filters.type);
        }
        if (filters.search && filters.search.trim().length > 0) {
            const term = filters.search.trim().toLowerCase();
            filtered = filtered.filter(
                (item) =>
                    item.title.toLowerCase().includes(term) ||
                    item.professionalName.toLowerCase().includes(term),
            );
        }
        return filtered
            .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime() || b.id.localeCompare(a.id))
            .slice(0, filters.limit)
            .map(toItem);
    }

    async countByType(patientId: string): Promise<PatientDocumentCountsByType> {
        const counts = createEmptyCountsByType();
        for (const item of this.items) {
            if (item.patientId === patientId) {
                counts[item.type] += 1;
            }
        }
        return counts;
    }

    async findById(patientId: string, documentId: string): Promise<PatientDocumentItem | null> {
        const found = this.items.find((item) => item.id === documentId && item.patientId === patientId);
        return found ? toItem(found) : null;
    }

    async findRecordByIdForUpdate(patientId: string, documentId: string): Promise<PatientDocumentRecord | null> {
        const found = this.items.find((item) => item.id === documentId && item.patientId === patientId);
        return found ? { ...found } : null;
    }

    async create(data: CreatePatientDocumentPersistenceInput): Promise<PatientDocumentRecord> {
        const now = new Date();
        const record: PatientDocumentRecord = {
            id: randomUUID(),
            patientId: data.patientId,
            type: data.type,
            title: data.title,
            issuedAt: data.issuedAt,
            professionalId: data.professionalId,
            professionalName: data.professionalName,
            professionalCouncil: data.professionalCouncil,
            departmentId: data.departmentId,
            departmentName: data.departmentName,
            payload: data.payload,
            updatedById: null,
            updatedByName: null,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(record);
        return { ...record };
    }

    async update(id: string, patientId: string, data: UpdatePatientDocumentPersistenceInput): Promise<PatientDocumentRecord | null> {
        const index = this.items.findIndex((item) => item.id === id && item.patientId === patientId);
        if (index === -1) return null;
        const current = this.items[index];
        const updated: PatientDocumentRecord = {
            ...current,
            title: data.title,
            issuedAt: data.issuedAt,
            professionalCouncil: data.professionalCouncil,
            departmentId: data.departmentId,
            departmentName: data.departmentName,
            payload: data.payload,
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
