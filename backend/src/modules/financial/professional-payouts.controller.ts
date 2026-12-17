import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type { PayoutStatementQuery, ProfessionalPayoutsListQuery } from './schemas/professional-payouts.schemas';
import type { ProfessionalPayoutsService } from './services/professional-payouts.service';

export class ProfessionalPayoutsController {
    constructor(private readonly professionalPayoutsService: ProfessionalPayoutsService) {}

    getStatement = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<PayoutStatementQuery>(req);
        const statement = await this.professionalPayoutsService.getStatement(query, req.user.id);
        return res.status(200).json(statement);
    };

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ProfessionalPayoutsListQuery>(req);
        const result = await this.professionalPayoutsService.list(query, req.user.id);
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payout = await this.professionalPayoutsService.show(id, req.user.id);
        return res.status(200).json({ payout });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payout = await this.professionalPayoutsService.create(req.body, req.user.id);
        return res.status(201).json({ payout });
    };

    reopen = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payout = await this.professionalPayoutsService.reopen(id, req.body, req.user.id);
        return res.status(200).json({ payout });
    };
}
