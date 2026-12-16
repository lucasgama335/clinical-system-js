import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { CreatePatientAccessGrantDTO, ListPatientAccessGrantsQuery } from './patient-access-grants.schemas';
import { PatientAccessGrantsService } from './patient-access-grants.service';

export class PatientAccessGrantsController {
    constructor(private readonly patientAccessGrantsService: PatientAccessGrantsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ListPatientAccessGrantsQuery>(req);
        const grants = await this.patientAccessGrantsService.listGrants(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ grants });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as CreatePatientAccessGrantDTO;
        const grant = await this.patientAccessGrantsService.createGrant(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ grant });
    };

    revoke = async (req: Request, res: Response): Promise<Response> => {
        const { grantId } = req.params as { grantId: string };
        await this.patientAccessGrantsService.revokeGrant(grantId, req.user.id);
        return res.status(204).send();
    };
}
