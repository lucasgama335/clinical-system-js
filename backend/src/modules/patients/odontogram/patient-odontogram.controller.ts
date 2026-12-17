import { Request, Response } from 'express';
import { CreatePatientOdontogramDTO, UpdatePatientOdontogramDTO } from './patient-odontogram.schemas';
import { PatientOdontogramService } from './patient-odontogram.service';

export class PatientOdontogramController {
    constructor(private readonly odontogramService: PatientOdontogramService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const odontograms = await this.odontogramService.list(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ odontograms });
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, odontogramId } = req.params as { id: string; odontogramId: string };
        const odontogram = await this.odontogramService.show(id, odontogramId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ odontogram });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as CreatePatientOdontogramDTO;
        const odontogram = await this.odontogramService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ odontogram });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, odontogramId } = req.params as { id: string; odontogramId: string };
        const payload = req.body as UpdatePatientOdontogramDTO;
        const odontogram = await this.odontogramService.update(id, odontogramId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ odontogram });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, odontogramId } = req.params as { id: string; odontogramId: string };
        await this.odontogramService.delete(id, odontogramId, req.user.id);
        return res.status(204).send();
    };
}
