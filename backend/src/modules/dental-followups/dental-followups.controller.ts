import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type { DentalFollowupsService } from './dental-followups.service';
import type {
    CreateDentalFollowupDTO,
    CreateDentalFollowupNoteDTO,
    CreateDentalLabelDTO,
    CreateDentalLaboratoryDTO,
    DentalFollowupsListQueryDTO,
    DentalFollowupUnapprovedBudgetsListQuery,
    UpdateDentalFollowupDTO,
    UpdateDentalFollowupLinksDTO,
    UpdateDentalFollowupStageDTO,
    UpdateDentalLabelDTO,
    UpdateDentalLaboratoryDTO,
} from './dental-followups.schemas';

export class DentalFollowupsController {
    constructor(private readonly service: DentalFollowupsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<DentalFollowupsListQueryDTO>(req);
        const result = await this.service.getBoard(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    unapprovedBudgets = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<DentalFollowupUnapprovedBudgetsListQuery>(req);
        const result = await this.service.listUnapprovedBudgets(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    options = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.service.getOptions(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    summary = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.service.getProfessionalSummary(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.getById(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.service.create(req.body as CreateDentalFollowupDTO, req.user.id);
        return res.status(201).json(result);
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.update(id, req.body as UpdateDentalFollowupDTO, req.user.id);
        return res.status(200).json(result);
    };

    updateStage = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.updateStage(id, req.body as UpdateDentalFollowupStageDTO, req.user.id);
        return res.status(200).json(result);
    };

    updateLinks = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.updateLinks(id, req.body as UpdateDentalFollowupLinksDTO, req.user.id);
        return res.status(200).json(result);
    };

    addNote = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.addNote(id, req.body as CreateDentalFollowupNoteDTO, req.user.id);
        return res.status(201).json(result);
    };

    createLabel = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.service.createLabel(req.body as CreateDentalLabelDTO, req.user.id);
        return res.status(201).json(result);
    };

    updateLabel = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.updateLabel(id, req.body as UpdateDentalLabelDTO, req.user.id);
        return res.status(200).json(result);
    };

    deleteLabel = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.deleteLabel(id, req.user.id);
        return res.status(204).send();
    };

    createLaboratory = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.service.createLaboratory(req.body as CreateDentalLaboratoryDTO, req.user.id);
        return res.status(201).json(result);
    };

    updateLaboratory = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.service.updateLaboratory(id, req.body as UpdateDentalLaboratoryDTO, req.user.id);
        return res.status(200).json(result);
    };

    deleteLaboratory = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.deleteLaboratory(id, req.user.id);
        return res.status(204).send();
    };
}
