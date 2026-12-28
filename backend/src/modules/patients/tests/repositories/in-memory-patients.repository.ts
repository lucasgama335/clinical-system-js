import { normalizeDigits } from '@/common/utils/cpf';
import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import { IPatientsRepository } from '../../registration/patients.repository';
import {
    CreatePatientPersistenceInput,
    Patient,
    PatientListItem,
    PatientsFilters,
    PatientsFindManyResponse,
    UpdatePatientPersistenceInput,
} from '../../registration/patients.types';

const NUMERIC_SEARCH_REGEX = /^[0-9.\-()\s/]+$/;

function toPatientListItem(patient: Patient): PatientListItem {
    return {
        id: patient.id,
        fullName: patient.fullName,
        socialName: patient.socialName,
        cpf: patient.cpf,
        birthDate: patient.birthDate,
        biologicalSex: patient.biologicalSex,
        isIncapable: patient.isIncapable,
        phone: patient.phone,
        email: patient.email,
        coverageType: patient.coverageType,
        insuranceName: patient.insuranceName,
        insuranceCardNumber: patient.insuranceCardNumber,
        insurancePlan: patient.insurancePlan,
        avatarUploadId: patient.avatarUploadId,
        createdAt: patient.createdAt,
        updatedAt: patient.updatedAt,
    };
}

export class InMemoryPatientsRepository implements IPatientsRepository {
    public items: Patient[] = [];
    public clinicalRecordPatientIds = new Set<string>();
    private txQueue: Promise<unknown> = Promise.resolve();

    async findMany(page: number, limit: number, filters?: PatientsFilters): Promise<PatientsFindManyResponse> {
        let filtered = [...this.items];

        if (filters?.search) {
            const rawSearch = filters.search.trim();
            const searchDigits = normalizeDigits(rawSearch);
            const isNumericOnlySearch = NUMERIC_SEARCH_REGEX.test(rawSearch);

            if (isNumericOnlySearch && searchDigits.length >= 2) {
                filtered = filtered.filter((patient) => {
                    const cpfMatch = searchDigits.length === 11 ? patient.cpf === searchDigits : false;
                    const phoneMatch = searchDigits.length >= 3 ? patient.phone.includes(searchDigits) : false;
                    return cpfMatch || phoneMatch;
                });
            } else {
                const term = rawSearch.toLowerCase();
                filtered = filtered.filter((patient) => {
                    const textMatch =
                        patient.fullName.toLowerCase().includes(term) ||
                        (patient.socialName?.toLowerCase().includes(term) ?? false) ||
                        (patient.email?.toLowerCase().includes(term) ?? false) ||
                        (patient.insuranceName?.toLowerCase().includes(term) ?? false);

                    if (textMatch) {
                        return true;
                    }

                    if (searchDigits.length >= 3) {
                        const cpfMatch = searchDigits.length === 11 ? patient.cpf === searchDigits : false;
                        return cpfMatch || patient.phone.includes(searchDigits);
                    }

                    return false;
                });
            }
        }

        if (filters?.coverageType) {
            filtered = filtered.filter((patient) => patient.coverageType === filters.coverageType);
        }

        if (filters?.startDate) {
            filtered = filtered.filter((patient) => patient.createdAt >= filters.startDate!);
        }

        if (filters?.endDate) {
            filtered = filtered.filter((patient) => patient.createdAt <= filters.endDate!);
        }

        filtered.sort((a, b) => {
            const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
            return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
        });

        const total = filtered.length;
        const offset = (page - 1) * limit;

        if (total === 0 || offset >= total) {
            return { patients: [], total };
        }

        return {
            patients: filtered.slice(offset, offset + limit).map(toPatientListItem),
            total,
        };
    }

    async findById(id: string): Promise<Patient | null> {
        const found = this.items.find((patient) => patient.id === id);
        return found ? { ...found } : null;
    }

    async findByIdForUpdate(id: string, _db: TransactionClient): Promise<Patient | null> {
        return this.findById(id);
    }

    async create(data: CreatePatientPersistenceInput, _db?: TransactionClient): Promise<Patient> {
        const now = new Date();
        const created: Patient = {
            id: crypto.randomUUID(),
            fullName: data.fullName,
            socialName: data.socialName ?? null,
            cpf: data.cpf,
            rg: data.rg ?? null,
            birthDate: data.birthDate,
            biologicalSex: data.biologicalSex,
            genderIdentity: data.genderIdentity ?? null,
            genderIdentityOther: data.genderIdentityOther ?? null,
            maritalStatus: data.maritalStatus ?? null,
            isIncapable: data.isIncapable ?? false,
            phone: data.phone,
            email: data.email ?? null,
            emergencyContactName: data.emergencyContactName ?? null,
            emergencyContactPhone: data.emergencyContactPhone ?? null,
            zipCode: data.zipCode ?? null,
            street: data.street ?? null,
            streetNumber: data.streetNumber ?? null,
            neighborhood: data.neighborhood ?? null,
            city: data.city ?? null,
            state: data.state ?? null,
            coverageType: data.coverageType ?? 'particular',
            insuranceName: data.insuranceName ?? null,
            insuranceCardNumber: data.insuranceCardNumber ?? null,
            insurancePlan: data.insurancePlan ?? null,
            occupation: data.occupation ?? null,
            workplace: data.workplace ?? null,
            administrativeNotes: data.administrativeNotes ?? null,
            spouseName: data.spouseName ?? null,
            spouseCpf: data.spouseCpf ?? null,
            spouseBirthDate: data.spouseBirthDate ?? null,
            spousePhone: data.spousePhone ?? null,
            legalGuardianName: data.legalGuardianName ?? null,
            legalGuardianRelationship: data.legalGuardianRelationship ?? null,
            legalGuardianCpf: data.legalGuardianCpf ?? null,
            legalGuardianBirthDate: data.legalGuardianBirthDate ?? null,
            legalGuardianPhone: data.legalGuardianPhone ?? null,
            whatsappOptIn: data.whatsappOptIn ?? false,
            whatsappOptInAt: data.whatsappOptInAt ?? null,
            whatsappOptInById: data.whatsappOptInById ?? null,
            whatsappOptInSource: data.whatsappOptInSource ?? null,
            whatsappConsentVersion: data.whatsappConsentVersion ?? null,
            whatsappOptOutAt: data.whatsappOptOutAt ?? null,
            whatsappWid: data.whatsappWid ?? null,
            whatsappWidCheckedAt: data.whatsappWidCheckedAt ?? null,
            whatsappInvalidNumberAt: data.whatsappInvalidNumberAt ?? null,
            whatsappLastRecallAt: data.whatsappLastRecallAt ?? null,
            whatsappLastRecommendationAt: data.whatsappLastRecommendationAt ?? null,
            whatsappConsecutiveIgnoredRecalls: data.whatsappConsecutiveIgnoredRecalls ?? 0,
            createdById: data.createdById ?? null,
            updatedById: data.updatedById ?? null,
            avatarUploadId: null,
            createdAt: now,
            updatedAt: now,
        };

        this.items.push(created);
        return { ...created };
    }

    async update(id: string, data: UpdatePatientPersistenceInput, _db?: TransactionClient): Promise<Patient | null> {
        const index = this.items.findIndex((patient) => patient.id === id);
        if (index === -1) {
            return null;
        }

        const current = this.items[index];
        const updated: Patient = {
            ...current,
            ...data,
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        };
        this.items[index] = updated;
        return { ...updated };
    }

    async updateAvatar(id: string, avatarUploadId: string | null, updatedById: string, _db?: TransactionClient): Promise<Patient | null> {
        const index = this.items.findIndex((patient) => patient.id === id);
        if (index === -1) {
            return null;
        }

        const current = this.items[index];
        const updated: Patient = {
            ...current,
            avatarUploadId,
            updatedById,
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        };
        this.items[index] = updated;
        return { ...updated };
    }

    async hasClinicalRecords(patientId: string, _db?: TransactionClient): Promise<boolean> {
        return this.clinicalRecordPatientIds.has(patientId);
    }

    async delete(id: string, _db?: TransactionClient): Promise<boolean> {
        const index = this.items.findIndex((patient) => patient.id === id);
        if (index === -1) {
            return false;
        }

        this.items.splice(index, 1);
        return true;
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        // Serializa transações concorrentes em memória e aplica rollback em caso de erro (espelhando o PostgreSQL)
        const run = this.txQueue.then(async () => {
            const snapshot = this.items.map((item) => ({ ...item }));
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
