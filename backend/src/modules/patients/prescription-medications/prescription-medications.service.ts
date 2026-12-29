import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import type { IPrescriptionMedicationsRepository } from './prescription-medications.repository';
import type {
    PrescriptionMedicationsListQuery,
    SavePrescriptionMedicationDTO,
    UpdatePrescriptionMedicationDTO,
} from './prescription-medications.schemas';
import type {
    PrescriptionMedicationsListResult,
    SavedPrescriptionMedicationView,
} from './prescription-medications.types';

const DUPLICATE_MEDICATION_MESSAGE = 'Já existe um medicamento salvo com esse nome e dosagem.';
const NOT_FOUND_MESSAGE = 'Medicamento salvo não encontrado.';
const STALE_VERSION_MESSAGE = 'Este medicamento salvo foi alterado em outro dispositivo. Recarregue antes de salvar.';

function isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

export class PrescriptionMedicationsService {
    constructor(private readonly repository: IPrescriptionMedicationsRepository) {}

    async list(query: PrescriptionMedicationsListQuery, actorId: string): Promise<PrescriptionMedicationsListResult> {
        assertActorId(actorId);
        const { medications, total } = await this.repository.findPaginated({
            ownerUserId: actorId,
            page: query.page,
            limit: query.limit,
            search: query.search,
        });
        return {
            medications,
            meta: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit) || 1,
            },
        };
    }

    async create(dto: SavePrescriptionMedicationDTO, actorId: string): Promise<SavedPrescriptionMedicationView> {
        assertActorId(actorId);
        const duplicate = await this.repository.findByKey(actorId, dto.medication, dto.dosage);
        if (duplicate) {
            throw new AppError(DUPLICATE_MEDICATION_MESSAGE, 409, 'SAVED_MEDICATION_DUPLICATE');
        }
        try {
            return await this.repository.create({ ...dto, ownerUserId: actorId });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new AppError(DUPLICATE_MEDICATION_MESSAGE, 409, 'SAVED_MEDICATION_DUPLICATE');
            }
            throw error;
        }
    }

    async update(
        id: string,
        dto: UpdatePrescriptionMedicationDTO,
        actorId: string,
    ): Promise<SavedPrescriptionMedicationView> {
        assertActorId(actorId);
        const existing = await this.repository.findById(id, actorId);
        if (!existing) {
            throw new AppError(NOT_FOUND_MESSAGE, 404);
        }
        if (dto.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
            throw new AppError(STALE_VERSION_MESSAGE, 409, 'STALE_VERSION');
        }
        const nextMedication = dto.medication ?? existing.medication;
        const nextDosage = dto.dosage ?? existing.dosage;
        const duplicate = await this.repository.findByKey(actorId, nextMedication, nextDosage, id);
        if (duplicate) {
            throw new AppError(DUPLICATE_MEDICATION_MESSAGE, 409, 'SAVED_MEDICATION_DUPLICATE');
        }
        const { expectedUpdatedAt: _expectedUpdatedAt, ...updateData } = dto;
        try {
            const updated = await this.repository.update(id, actorId, updateData);
            if (!updated) {
                throw new AppError(NOT_FOUND_MESSAGE, 404);
            }
            return updated;
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new AppError(DUPLICATE_MEDICATION_MESSAGE, 409, 'SAVED_MEDICATION_DUPLICATE');
            }
            throw error;
        }
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const deleted = await this.repository.delete(id, actorId);
        if (!deleted) {
            throw new AppError(NOT_FOUND_MESSAGE, 404);
        }
    }
}
