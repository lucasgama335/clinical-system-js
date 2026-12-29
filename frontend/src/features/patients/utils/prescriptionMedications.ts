import type {
    SavedPrescriptionMedication,
    SavePrescriptionMedicationPayload,
} from '../types';

export interface PrescriptionItemFormInput {
    medication: string;
    dosage: string;
    route: string;
    frequency: string;
    duration: string;
    quantity: string;
    instructions: string;
}

export function toSavedMedicationPayload(
    item: PrescriptionItemFormInput,
): SavePrescriptionMedicationPayload {
    return {
        medication: item.medication.trim(),
        dosage: item.dosage.trim(),
        route: item.route.trim() || null,
        frequency: item.frequency.trim(),
        duration: item.duration.trim(),
        quantity: item.quantity.trim() || null,
        instructions: item.instructions.trim() || null,
    };
}

export function savedMedicationToFormItem(
    saved: SavedPrescriptionMedication,
): PrescriptionItemFormInput {
    return {
        medication: saved.medication,
        dosage: saved.dosage,
        route: saved.route ?? '',
        frequency: saved.frequency,
        duration: saved.duration,
        quantity: saved.quantity ?? '',
        instructions: saved.instructions ?? '',
    };
}

export function buildSavedMedicationKey(medication: string, dosage: string): string {
    return `${medication.trim().toLowerCase()}|${dosage.trim().toLowerCase()}`;
}
