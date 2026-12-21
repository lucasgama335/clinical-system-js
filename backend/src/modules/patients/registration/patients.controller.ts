import { getValidatedParams, getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { CreatePatientDTO, PatientsListQuery, SetPatientAvatarDTO, UpdatePatientDTO } from './patients.schemas';
import { PatientsService } from './patients.service';

export class PatientsController {
    constructor(private readonly patientsService: PatientsService) {}

    communicationConsentPolicy = async (_req: Request, res: Response): Promise<Response> => {
        const policy = this.patientsService.getCommunicationConsentPolicy();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ policy });
    };

    access = async (req: Request, res: Response): Promise<Response> => {
        const access = await this.patientsService.getAccessSummary(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(access);
    };

    list = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, coverageType, startDate, endDate } = getValidatedQuery<PatientsListQuery>(req);
        const result = await this.patientsService.list(
            page,
            limit,
            {
                search,
                coverageType,
                startDate,
                endDate,
            },
            req.user.id,
        );
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const patient = await this.patientsService.show(id, req.user.id);
        return res.status(200).json({ patient });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body as CreatePatientDTO;
        const patient = await this.patientsService.create(data, req.user.id);
        return res.status(201).json({ patient });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const data = req.body as UpdatePatientDTO;
        const patient = await this.patientsService.update(id, data, req.user.id);
        return res.status(200).json({ patient });
    };

    setAvatar = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const { uploadId } = req.body as SetPatientAvatarDTO;
        const patient = await this.patientsService.setAvatar(id, uploadId, req.user.id);
        return res.status(200).json({ patient });
    };

    removeAvatar = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const patient = await this.patientsService.removeAvatar(id, req.user.id);
        return res.status(200).json({ patient });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.patientsService.delete(id, req.user.id);
        return res.status(204).send();
    };
}
