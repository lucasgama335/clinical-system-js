import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type {
    PrescriptionMedicationsListQuery,
    SavePrescriptionMedicationDTO,
    UpdatePrescriptionMedicationDTO,
} from './prescription-medications.schemas';
import type { PrescriptionMedicationsService } from './prescription-medications.service';

export class PrescriptionMedicationsController {
    constructor(private readonly service: PrescriptionMedicationsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<PrescriptionMedicationsListQuery>(req);
        const result = await this.service.list(query, req.user.id);
        return res.status(200).json(result);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const dto = req.body as SavePrescriptionMedicationDTO;
        const medication = await this.service.create(dto, req.user.id);
        return res.status(201).json({ medication });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const dto = req.body as UpdatePrescriptionMedicationDTO;
        const medication = await this.service.update(id, dto, req.user.id);
        return res.status(200).json({ medication });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.delete(id, req.user.id);
        return res.status(204).send();
    };
}
