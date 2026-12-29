import { beforeEach, describe, expect, it } from 'vitest';
import { PrescriptionMedicationsService } from '../prescription-medications.service';
import type { SavePrescriptionMedicationDTO } from '../prescription-medications.schemas';
import { InMemoryPrescriptionMedicationsRepository } from './repositories/in-memory-prescription-medications.repository';

const DOCTOR_A_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_B_ID = '22222222-2222-4222-8222-222222222222';

const createPayload: SavePrescriptionMedicationDTO = {
    medication: 'Dipirona sódica',
    dosage: '500 mg',
    route: 'Via oral',
    frequency: '1 comprimido de 6/6h',
    duration: '5 dias',
    quantity: '1 caixa (20 comprimidos)',
    instructions: 'Tomar após as refeições',
};

describe('[UNIT TEST]: Medicamentos salvos de receituário - serviço', () => {
    let repo: InMemoryPrescriptionMedicationsRepository;
    let service: PrescriptionMedicationsService;

    beforeEach(() => {
        repo = new InMemoryPrescriptionMedicationsRepository();
        service = new PrescriptionMedicationsService(repo);
    });

    it('cria medicamento, lista com busca e paginação ordenado alfabeticamente', async () => {
        await service.create(createPayload, DOCTOR_A_ID);
        await service.create({ ...createPayload, medication: 'Amoxicilina', dosage: '500 mg' }, DOCTOR_A_ID);

        const list = await service.list({ page: 1, limit: 1, search: undefined }, DOCTOR_A_ID);
        expect(list.medications).toHaveLength(1);
        expect(list.medications[0]?.medication).toBe('Amoxicilina');
        expect(list.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

        const searched = await service.list({ page: 1, limit: 20, search: 'dipirona' }, DOCTOR_A_ID);
        expect(searched.medications).toHaveLength(1);
        expect(searched.medications[0]?.medication).toBe('Dipirona sódica');
        expect(searched.medications[0]).not.toHaveProperty('ownerUserId');
    });

    it('isola a biblioteca por profissional', async () => {
        const created = await service.create(createPayload, DOCTOR_A_ID);

        expect((await service.list({ page: 1, limit: 20 }, DOCTOR_B_ID)).medications).toHaveLength(0);
        await expect(service.update(created.id, { dosage: '1 g' }, DOCTOR_B_ID)).rejects.toMatchObject({
            statusCode: 404,
        });
        await expect(service.delete(created.id, DOCTOR_B_ID)).rejects.toMatchObject({ statusCode: 404 });

        const sameMedicationFromB = await service.create(createPayload, DOCTOR_B_ID);
        expect(sameMedicationFromB.id).not.toBe(created.id);
        expect((await service.list({ page: 1, limit: 20 }, DOCTOR_A_ID)).medications).toHaveLength(1);
    });

    it('rejeita duplicidade de medicamento + dosagem case-insensitive para o mesmo profissional', async () => {
        await service.create(createPayload, DOCTOR_A_ID);
        await expect(
            service.create(
                { ...createPayload, medication: '  DIPIRONA SÓDICA ', dosage: '500 MG' },
                DOCTOR_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409, code: 'SAVED_MEDICATION_DUPLICATE' });
        const otherDosage = await service.create({ ...createPayload, dosage: '1 g' }, DOCTOR_A_ID);
        expect(otherDosage.dosage).toBe('1 g');
    });

    it('atualiza respeitando expectedUpdatedAt e conflito de chave', async () => {
        const first = await service.create(createPayload, DOCTOR_A_ID);
        const second = await service.create(
            { ...createPayload, medication: 'Amoxicilina', dosage: '500 mg' },
            DOCTOR_A_ID,
        );

        await expect(
            service.update(
                first.id,
                { expectedUpdatedAt: new Date(0).toISOString(), duration: '7 dias' },
                DOCTOR_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });

        await expect(
            service.update(
                first.id,
                { medication: 'amoxicilina', dosage: '500 mg' },
                DOCTOR_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409, code: 'SAVED_MEDICATION_DUPLICATE' });

        const updated = await service.update(
            first.id,
            {
                duration: '7 dias',
                instructions: null,
                expectedUpdatedAt: first.updatedAt.toISOString(),
            },
            DOCTOR_A_ID,
        );
        expect(updated.duration).toBe('7 dias');
        expect(updated.instructions).toBeNull();
        expect(updated.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
        expect(second.id).not.toBe(first.id);
    });

    it('exclui definitivamente e retorna 404 para inexistente', async () => {
        const created = await service.create(createPayload, DOCTOR_A_ID);
        await service.delete(created.id, DOCTOR_A_ID);

        expect((await service.list({ page: 1, limit: 20 }, DOCTOR_A_ID)).medications).toHaveLength(0);
        await expect(service.delete(created.id, DOCTOR_A_ID)).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.update(created.id, { dosage: '1 g' }, DOCTOR_A_ID)).rejects.toMatchObject({
            statusCode: 404,
        });
    });
});
