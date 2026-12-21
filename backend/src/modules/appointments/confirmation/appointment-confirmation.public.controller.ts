import { Request, Response } from 'express';
import { AppointmentConfirmationService } from './appointment-confirmation.service';

export class AppointmentConfirmationPublicController {
    constructor(private readonly appointmentConfirmationService: AppointmentConfirmationService) {}

    getState = async (req: Request, res: Response): Promise<Response> => {
        const { token } = req.params as { token: string };
        const result = await this.appointmentConfirmationService.getState(token);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    confirm = async (req: Request, res: Response): Promise<Response> => {
        const { token } = req.params as { token: string };
        const result = await this.appointmentConfirmationService.confirm(token);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
