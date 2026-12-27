import { getValidatedParams, getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { CreatePatientFileDTO, PatientFileParams, PatientFilesListQuery } from './patient-files.schemas';
import { PatientFilesService } from './patient-files.service';

export class PatientFilesController {
    constructor(private readonly patientFilesService: PatientFilesService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const query = getValidatedQuery<PatientFilesListQuery>(req);
        const result = await this.patientFilesService.list(id, req.user.id, query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const payload = req.body as CreatePatientFileDTO;
        const file = await this.patientFilesService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ file });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, fileId } = getValidatedParams<PatientFileParams>(req);
        await this.patientFilesService.delete(id, fileId, req.user.id);
        return res.status(204).send();
    };
}
