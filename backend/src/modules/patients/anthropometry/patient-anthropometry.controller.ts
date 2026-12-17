import { Request, Response } from 'express';
import { CreatePatientAnthropometryDTO, UpdatePatientAnthropometryDTO } from './patient-anthropometry.schemas';
import { PatientAnthropometryService } from './patient-anthropometry.service';

export class PatientAnthropometryController {
    constructor(private readonly anthropometryService: PatientAnthropometryService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const assessments = await this.anthropometryService.list(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ assessments });
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, assessmentId } = req.params as { id: string; assessmentId: string };
        const assessment = await this.anthropometryService.show(id, assessmentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ assessment });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as CreatePatientAnthropometryDTO;
        const assessment = await this.anthropometryService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ assessment });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, assessmentId } = req.params as { id: string; assessmentId: string };
        const payload = req.body as UpdatePatientAnthropometryDTO;
        const assessment = await this.anthropometryService.update(id, assessmentId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ assessment });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, assessmentId } = req.params as { id: string; assessmentId: string };
        await this.anthropometryService.delete(id, assessmentId, req.user.id);
        return res.status(204).send();
    };
}
