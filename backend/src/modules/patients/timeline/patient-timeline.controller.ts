import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { PatientTimelineService } from './patient-timeline.service';
import { PatientTimelineListQuery } from './patient-timeline.schemas';

export class PatientTimelineController {
    constructor(private readonly patientTimelineService: PatientTimelineService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { limit, cursor, category, startDate, endDate } = getValidatedQuery<PatientTimelineListQuery>(req);

        const result = await this.patientTimelineService.listByPatient(
            id,
            req.user.id,
            limit,
            {
                category,
                startDate,
                endDate,
            },
            cursor,
        );

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
