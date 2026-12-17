import { TransactionClient } from '@/database';
import { randomUUID } from 'node:crypto';
import { IPatientOdontogramRepository } from '../../odontogram/patient-odontogram.repository';
import {
    CreatePatientOdontogramPersistenceInput,
    OdontogramDentitionMode,
    PatientOdontogramRecord,
    PatientOdontogramView,
    UpdatePatientOdontogramPersistenceInput,
} from '../../odontogram/patient-odontogram.types';

function toView(record: PatientOdontogramRecord): PatientOdontogramView {
    const dentitionMode: OdontogramDentitionMode = record.dentitionMode === 'deciduous' ? 'deciduous' : 'permanent';
    return {
        id: record.id,
        patientId: record.patientId,
        title: record.title,
        recordedAt: record.recordedAt,
        dentitionMode,
        teeth: record.teeth,
        generalNotes: record.generalNotes,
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

export class InMemoryPatientOdontogramRepository implements IPatientOdontogramRepository {
    public items: PatientOdontogramRecord[] = [];

    async findManyByPatientId(patientId: string): Promise<PatientOdontogramView[]> {
        return this.items
            .filter((item) => item.patientId === patientId)
            .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime() || b.id.localeCompare(a.id))
            .map(toView);
    }

    async findById(patientId: string, odontogramId: string): Promise<PatientOdontogramView | null> {
        const found = this.items.find((item) => item.id === odontogramId && item.patientId === patientId);
        return found ? toView(found) : null;
    }

    async findRecordByIdForUpdate(patientId: string, odontogramId: string): Promise<PatientOdontogramRecord | null> {
        const found = this.items.find((item) => item.id === odontogramId && item.patientId === patientId);
        return found ? { ...found } : null;
    }

    async create(data: CreatePatientOdontogramPersistenceInput): Promise<PatientOdontogramRecord> {
        const now = new Date();
        const record: PatientOdontogramRecord = {
            id: randomUUID(),
            patientId: data.patientId,
            title: data.title,
            recordedAt: data.recordedAt,
            dentitionMode: data.dentitionMode,
            teeth: data.teeth,
            generalNotes: data.generalNotes,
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

    async update(id: string, patientId: string, data: UpdatePatientOdontogramPersistenceInput): Promise<PatientOdontogramRecord | null> {
        const index = this.items.findIndex((item) => item.id === id && item.patientId === patientId);
        if (index === -1) return null;
        const current = this.items[index];
        const updated: PatientOdontogramRecord = {
            ...current,
            title: data.title,
            recordedAt: data.recordedAt,
            dentitionMode: data.dentitionMode,
            teeth: data.teeth,
            generalNotes: data.generalNotes,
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
