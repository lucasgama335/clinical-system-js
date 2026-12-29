import type { savedPrescriptionMedications } from '@/database/schema';

export type SavedPrescriptionMedicationRow = typeof savedPrescriptionMedications.$inferSelect;

export interface SavedPrescriptionMedicationView {
    id: string;
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface PrescriptionMedicationsListFilters {
    ownerUserId: string;
    page: number;
    limit: number;
    search?: string;
}

export interface PrescriptionMedicationsListResult {
    medications: SavedPrescriptionMedicationView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface SavedPrescriptionMedicationInput {
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
}
