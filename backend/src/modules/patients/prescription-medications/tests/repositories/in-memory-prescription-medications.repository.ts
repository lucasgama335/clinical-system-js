import crypto from 'node:crypto';
import type { IPrescriptionMedicationsRepository } from '../../prescription-medications.repository';
import type {
    PrescriptionMedicationsListFilters,
    SavedPrescriptionMedicationInput,
    SavedPrescriptionMedicationRow,
    SavedPrescriptionMedicationView,
} from '../../prescription-medications.types';

export class InMemoryPrescriptionMedicationsRepository implements IPrescriptionMedicationsRepository {
    public medications = new Map<string, SavedPrescriptionMedicationRow>();

    private toView(row: SavedPrescriptionMedicationRow): SavedPrescriptionMedicationView {
        return {
            id: row.id,
            medication: row.medication,
            dosage: row.dosage,
            route: row.route,
            frequency: row.frequency,
            duration: row.duration,
            quantity: row.quantity,
            instructions: row.instructions,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    }

    async findPaginated(filters: PrescriptionMedicationsListFilters): Promise<{
        medications: SavedPrescriptionMedicationView[];
        total: number;
    }> {
        const needle = filters.search?.toLowerCase();
        const filtered = Array.from(this.medications.values())
            .filter((row) => row.ownerUserId === filters.ownerUserId)
            .filter((row) =>
                needle
                    ? row.medication.toLowerCase().includes(needle) ||
                      row.dosage.toLowerCase().includes(needle) ||
                      row.frequency.toLowerCase().includes(needle)
                    : true,
            )
            .sort((a, b) => {
                const byMedication = a.medication.toLowerCase().localeCompare(b.medication.toLowerCase());
                if (byMedication !== 0) return byMedication;
                return a.dosage.toLowerCase().localeCompare(b.dosage.toLowerCase());
            });
        const offset = (filters.page - 1) * filters.limit;
        return {
            medications: filtered.slice(offset, offset + filters.limit).map((row) => this.toView(row)),
            total: filtered.length,
        };
    }

    async findById(id: string, ownerUserId: string): Promise<SavedPrescriptionMedicationView | null> {
        const row = this.medications.get(id);
        if (!row || row.ownerUserId !== ownerUserId) return null;
        return this.toView(row);
    }

    async findByKey(
        ownerUserId: string,
        medication: string,
        dosage: string,
        excludeId?: string,
    ): Promise<{ id: string; medication: string; dosage: string } | null> {
        const medicationKey = medication.trim().toLowerCase();
        const dosageKey = dosage.trim().toLowerCase();
        for (const row of this.medications.values()) {
            if (
                row.ownerUserId === ownerUserId &&
                row.id !== excludeId &&
                row.medication.trim().toLowerCase() === medicationKey &&
                row.dosage.trim().toLowerCase() === dosageKey
            ) {
                return { id: row.id, medication: row.medication, dosage: row.dosage };
            }
        }
        return null;
    }

    async create(
        data: SavedPrescriptionMedicationInput & { ownerUserId: string },
    ): Promise<SavedPrescriptionMedicationView> {
        const now = new Date();
        const row: SavedPrescriptionMedicationRow = {
            id: crypto.randomUUID(),
            ownerUserId: data.ownerUserId,
            medication: data.medication,
            dosage: data.dosage,
            route: data.route,
            frequency: data.frequency,
            duration: data.duration,
            quantity: data.quantity,
            instructions: data.instructions,
            createdAt: now,
            updatedAt: now,
        };
        this.medications.set(row.id, row);
        return this.toView(row);
    }

    async update(
        id: string,
        ownerUserId: string,
        data: Partial<SavedPrescriptionMedicationInput>,
    ): Promise<SavedPrescriptionMedicationView | null> {
        const existing = this.medications.get(id);
        if (!existing || existing.ownerUserId !== ownerUserId) return null;
        const updated: SavedPrescriptionMedicationRow = {
            ...existing,
            ...(data.medication !== undefined ? { medication: data.medication } : {}),
            ...(data.dosage !== undefined ? { dosage: data.dosage } : {}),
            ...(data.route !== undefined ? { route: data.route } : {}),
            ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
            ...(data.duration !== undefined ? { duration: data.duration } : {}),
            ...(data.quantity !== undefined ? { quantity: data.quantity } : {}),
            ...(data.instructions !== undefined ? { instructions: data.instructions } : {}),
            updatedAt: new Date(existing.updatedAt.getTime() + 1),
        };
        this.medications.set(id, updated);
        return this.toView(updated);
    }

    async delete(id: string, ownerUserId: string): Promise<boolean> {
        const existing = this.medications.get(id);
        if (!existing || existing.ownerUserId !== ownerUserId) return false;
        return this.medications.delete(id);
    }
}
