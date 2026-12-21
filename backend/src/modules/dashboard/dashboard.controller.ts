import { Request, Response } from 'express';
import { DashboardService } from './dashboard.service';

export class DashboardController {
    constructor(private readonly dashboardService: DashboardService) {}

    getBirthdays = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.dashboardService.getBirthdaysOfDay(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
