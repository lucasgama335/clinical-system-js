import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type { ClinicalServiceOptionsQuery, ClinicalServicesListQuery, PaymentMethodsListQuery, ProfessionalCommissionsListQuery } from './schemas/financial-settings.schemas';
import type { ClinicalServicesService } from './services/clinical-services.service';
import type { PaymentMethodsService } from './services/payment-methods.service';
import type { ProfessionalCommissionsService } from './services/professional-commissions.service';

export class FinancialSettingsController {
    constructor(
        private readonly clinicalServicesService: ClinicalServicesService,
        private readonly paymentMethodsService: PaymentMethodsService,
        private readonly professionalCommissionsService: ProfessionalCommissionsService,
    ) {}

    listServices = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ClinicalServicesListQuery>(req);
        const result = await this.clinicalServicesService.list(query, req.user.id);
        return res.status(200).json(result);
    };

    listServiceOptions = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ClinicalServiceOptionsQuery>(req);
        const result = await this.clinicalServicesService.listForSelection(query, req.user.id);
        return res.status(200).json(result);
    };

    listServiceDepartments = async (_req: Request, res: Response): Promise<Response> => {
        const departments = await this.clinicalServicesService.listDepartments();
        return res.status(200).json({ departments });
    };

    listLinkableProfessionals = async (_req: Request, res: Response): Promise<Response> => {
        const professionals = await this.professionalCommissionsService.listLinkableProfessionals();
        return res.status(200).json({ professionals });
    };

    createService = async (req: Request, res: Response): Promise<Response> => {
        const service = await this.clinicalServicesService.create(req.body, req.user.id);
        return res.status(201).json({ service });
    };

    updateService = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const service = await this.clinicalServicesService.update(id, req.body, req.user.id);
        return res.status(200).json({ service });
    };

    deleteService = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.clinicalServicesService.delete(id, req.user.id);
        return res.status(204).send();
    };

    listPaymentMethods = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<PaymentMethodsListQuery>(req);
        const paymentMethods = await this.paymentMethodsService.list(req.user.id, query);
        return res.status(200).json({ paymentMethods });
    };

    createPaymentMethod = async (req: Request, res: Response): Promise<Response> => {
        const paymentMethod = await this.paymentMethodsService.create(req.body, req.user.id);
        return res.status(201).json({ paymentMethod });
    };

    updatePaymentMethod = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const paymentMethod = await this.paymentMethodsService.update(id, req.body, req.user.id);
        return res.status(200).json({ paymentMethod });
    };

    deletePaymentMethod = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.paymentMethodsService.delete(id, req.user.id);
        return res.status(204).send();
    };

    listCommissions = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ProfessionalCommissionsListQuery>(req);
        const result = await this.professionalCommissionsService.list(query, req.user.id);
        return res.status(200).json(result);
    };

    upsertCommission = async (req: Request, res: Response): Promise<Response> => {
        const { professionalId } = req.params as { professionalId: string };
        const commission = await this.professionalCommissionsService.upsert(professionalId, req.body, req.user.id);
        return res.status(200).json({ commission });
    };
}
