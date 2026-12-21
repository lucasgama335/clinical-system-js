import { getValidatedQuery } from '@/common/http/typed-request';
import { WhatsappAppointmentConfirmationService } from '@/modules/whatsapp/services/whatsapp-appointment-confirmation.service';
import { Request, Response } from 'express';
import { AppointmentGrantsService } from './appointment-grants.service';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentGrantDTO, ListAppointmentGrantsQuery } from './schemas/appointment-grants.schemas';
import {
    AppointmentsConflictsQuery,
    AppointmentsListQuery,
    AppointmentsSummaryQuery,
    CreateAppointmentDTO,
    UpdateAppointmentDTO,
    UpdateAppointmentStatusDTO,
} from './schemas/appointments.schemas';

export class AppointmentsController {
    constructor(
        private readonly appointmentsService: AppointmentsService,
        private readonly appointmentGrantsService: AppointmentGrantsService,
        private readonly whatsappConfirmationService?: WhatsappAppointmentConfirmationService,
    ) {}

    private requireWhatsappConfirmationService(): WhatsappAppointmentConfirmationService {
        if (!this.whatsappConfirmationService) {
            throw new Error('Serviço de confirmação por WhatsApp não configurado.');
        }
        return this.whatsappConfirmationService;
    }

    access = async (req: Request, res: Response): Promise<Response> => {
        const access = await this.appointmentsService.getAccessSummary(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(access);
    };

    activeAttendance = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.appointmentsService.getActiveAttendance(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    waitingQueue = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.appointmentsService.getWaitingQueue(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    createGrant = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as CreateAppointmentGrantDTO;
        const grant = await this.appointmentGrantsService.createGrant(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ grant });
    };

    listGrants = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ListAppointmentGrantsQuery>(req);
        const grants = await this.appointmentGrantsService.listGrants(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ grants });
    };

    revokeGrant = async (req: Request, res: Response): Promise<Response> => {
        const { grantId } = req.params as { grantId: string };
        await this.appointmentGrantsService.revokeGrant(grantId, req.user.id);
        return res.status(204).send();
    };

    list = async (req: Request, res: Response): Promise<Response> => {
        const filters = getValidatedQuery<AppointmentsListQuery>(req);
        const result = await this.appointmentsService.list(req.user.id, filters);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    summary = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<AppointmentsSummaryQuery>(req);
        const result = await this.appointmentsService.getSummary(req.user.id, query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    professionals = async (req: Request, res: Response): Promise<Response> => {
        const professionals = await this.appointmentsService.listProfessionals(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ professionals });
    };

    conflicts = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<AppointmentsConflictsQuery>(req);
        const conflicts = await this.appointmentsService.checkConflicts(req.user.id, query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ conflicts });
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const appointment = await this.appointmentsService.show(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ appointment });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as CreateAppointmentDTO;
        const appointment = await this.appointmentsService.create(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ appointment });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as UpdateAppointmentDTO;
        const appointment = await this.appointmentsService.update(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ appointment });
    };

    updateStatus = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as UpdateAppointmentStatusDTO;
        const appointment = await this.appointmentsService.updateStatus(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ appointment });
    };

    whatsappConfirmationPreview = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const record = await this.appointmentsService.getRecordForWhatsappConfirmation(id, req.user.id);
        const result = await this.requireWhatsappConfirmationService().preview(record);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    whatsappConfirmationSend = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const record = await this.appointmentsService.getRecordForWhatsappConfirmation(id, req.user.id);
        const result = await this.requireWhatsappConfirmationService().send(record, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.appointmentsService.delete(id, req.user.id);
        return res.status(204).send();
    };
}
