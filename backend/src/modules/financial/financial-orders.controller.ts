import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type { FinancialOrdersListQuery } from './schemas/financial-orders.schemas';
import type { AppointmentServicesService } from './services/appointment-services.service';
import type { FinancialOrdersService } from './services/financial-orders.service';

export class FinancialOrdersController {
    constructor(
        private readonly appointmentServicesService: AppointmentServicesService,
        private readonly financialOrdersService: FinancialOrdersService,
    ) {}

    getCheckoutContext = async (req: Request, res: Response): Promise<Response> => {
        const context = await this.financialOrdersService.getCheckoutContext(req.user.id);
        return res.status(200).json(context);
    };

    getAppointmentSummary = async (req: Request, res: Response): Promise<Response> => {
        const { appointmentId } = req.params as { appointmentId: string };
        const summary = await this.appointmentServicesService.getAppointmentSummary(appointmentId, req.user.id);
        return res.status(200).json(summary);
    };

    setAppointmentServices = async (req: Request, res: Response): Promise<Response> => {
        const { appointmentId } = req.params as { appointmentId: string };
        const services = await this.appointmentServicesService.setAppointmentServices(
            appointmentId,
            req.body.services,
            req.user.id,
        );
        return res.status(200).json({ services });
    };

    listOrders = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<FinancialOrdersListQuery>(req);
        const result = await this.financialOrdersService.list(query, req.user.id);
        return res.status(200).json(result);
    };

    showOrder = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const order = await this.financialOrdersService.show(id, req.user.id);
        return res.status(200).json({ order });
    };

    createOrder = async (req: Request, res: Response): Promise<Response> => {
        const order = await this.financialOrdersService.create(req.body, req.user.id);
        return res.status(201).json({ order });
    };

    addOrderPayments = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const order = await this.financialOrdersService.recordPayments(id, req.body, req.user.id);
        return res.status(200).json({ order });
    };

    updateOrder = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const order = await this.financialOrdersService.update(id, req.body, req.user.id);
        return res.status(200).json({ order });
    };

    deleteOrder = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.financialOrdersService.delete(id, req.user.id);
        return res.status(204).send();
    };
}
