import { Request, Response } from 'express';
import { PatientClinicalProfileService } from './patient-clinical-profile.service';
import { UpsertPatientClinicalProfileDTO } from './schemas/patient-clinical-profile.schemas';

export class PatientClinicalProfileController {
    constructor(private readonly clinicalProfileService: PatientClinicalProfileService) {}

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const clinicalProfile = await this.clinicalProfileService.show(id, req.user.id);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ clinicalProfile });
    };

    upsert = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as UpsertPatientClinicalProfileDTO;
        const clinicalProfile = await this.clinicalProfileService.upsert(id, payload, req.user.id);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ clinicalProfile });
    };
}
