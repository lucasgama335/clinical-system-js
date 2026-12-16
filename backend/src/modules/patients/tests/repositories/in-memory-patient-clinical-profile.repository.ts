import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import { IPatientClinicalProfileRepository, PatientClinicalProfileWithActor } from '../../clinical-profile/patient-clinical-profile.repository';
import { PatientClinicalProfileRecord, UpsertPatientClinicalProfilePersistenceInput } from '../../clinical-profile/patient-clinical-profile.types';

function cloneRecord(record: PatientClinicalProfileRecord): PatientClinicalProfileRecord {
    return {
        ...record,
        allergies: record.allergies.map((item) => ({ ...item })),
        chronicConditions: record.chronicConditions.map((item) => ({ ...item })),
        continuousMedications: record.continuousMedications.map((item) => ({ ...item })),
        pastSurgeries: record.pastSurgeries.map((item) => ({ ...item })),
        createdAt: new Date(record.createdAt),
        updatedAt: new Date(record.updatedAt),
    };
}

export class InMemoryPatientClinicalProfileRepository implements IPatientClinicalProfileRepository {
    public items: PatientClinicalProfileRecord[] = [];
    public actorNamesById = new Map<string, string>();
    private txQueue: Promise<unknown> = Promise.resolve();

    async findByPatientId(patientId: string): Promise<PatientClinicalProfileWithActor | null> {
        const found = this.items.find((item) => item.patientId === patientId);
        if (!found) {
            return null;
        }

        const liveActorName = found.updatedById ? this.actorNamesById.get(found.updatedById) : undefined;
        const updatedByName = liveActorName ?? found.updatedByName?.trim() ?? null;

        return {
            profile: cloneRecord(found),
            updatedByName,
        };
    }

    async findByPatientIdForUpdate(patientId: string, _db: TransactionClient): Promise<PatientClinicalProfileRecord | null> {
        const found = this.items.find((item) => item.patientId === patientId);
        return found ? cloneRecord(found) : null;
    }

    async create(data: UpsertPatientClinicalProfilePersistenceInput, _db?: TransactionClient): Promise<PatientClinicalProfileRecord> {
        const now = new Date();
        const record: PatientClinicalProfileRecord = {
            id: crypto.randomUUID(),
            patientId: data.patientId,
            bloodType: data.bloodType,
            hasKnownAllergies: data.hasKnownAllergies,
            allergies: data.allergies.map((item) => ({ ...item })),
            clinicalAlerts: data.clinicalAlerts,
            chronicConditions: data.chronicConditions.map((item) => ({ ...item })),
            continuousMedications: data.continuousMedications.map((item) => ({ ...item })),
            pastSurgeries: data.pastSurgeries.map((item) => ({ ...item })),
            familyHistory: data.familyHistory,
            smokingStatus: data.smokingStatus,
            alcoholUse: data.alcoholUse,
            physicalActivity: data.physicalActivity,
            generalClinicalNotes: data.generalClinicalNotes,
            updatedById: data.updatedById,
            updatedByName: data.updatedByName,
            createdAt: now,
            updatedAt: now,
        };

        this.items.push(record);
        return cloneRecord(record);
    }

    async update(patientId: string, data: Omit<UpsertPatientClinicalProfilePersistenceInput, 'patientId'>, _db?: TransactionClient): Promise<PatientClinicalProfileRecord | null> {
        const index = this.items.findIndex((item) => item.patientId === patientId);
        if (index === -1) {
            return null;
        }

        const updated: PatientClinicalProfileRecord = {
            ...this.items[index],
            ...data,
            allergies: data.allergies.map((item) => ({ ...item })),
            chronicConditions: data.chronicConditions.map((item) => ({ ...item })),
            continuousMedications: data.continuousMedications.map((item) => ({ ...item })),
            pastSurgeries: data.pastSurgeries.map((item) => ({ ...item })),
            updatedAt: new Date(),
        };

        this.items[index] = updated;
        return cloneRecord(updated);
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        // Serializa transações concorrentes e aplica rollback em memória em caso de erro
        const run = this.txQueue.then(async () => {
            const snapshot = this.items.map(cloneRecord);
            try {
                return await fn({} as TransactionClient);
            } catch (error) {
                this.items = snapshot;
                throw error;
            }
        });
        this.txQueue = run.catch(() => undefined);
        return run;
    }
}
