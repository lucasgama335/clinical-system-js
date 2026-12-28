import { AppError } from '@/common/exceptions/AppError';
import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { CreateClinicalEvolutionGrantDTO, ListClinicalEvolutionGrantsQuery } from '../grants/patient-clinical-evolution-grants.schemas';
import {
    CreatePatientClinicalEvolutionDTO,
    PatientClinicalEvolutionsListQuery,
    PatientClinicalEvolutionsPrintQuery,
    UpdatePatientClinicalEvolutionDTO,
} from './patient-clinical-evolutions.schemas';
import { PatientClinicalEvolutionsService } from './patient-clinical-evolutions.service';
import { ImproveClinicalEvolutionTextDTO } from './clinical-evolution-text-improvement.schemas';
import { ClinicalEvolutionTextImprovementService } from './clinical-evolution-text-improvement.service';
export class PatientClinicalEvolutionsController {
    constructor(
        private readonly evolutionsService: PatientClinicalEvolutionsService,
        private readonly textImprovementService?: ClinicalEvolutionTextImprovementService,
    ) {}
    createGrant = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as CreateClinicalEvolutionGrantDTO;
        const grant = await this.evolutionsService.createGrant(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ grant });
    };
    listGrants = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ListClinicalEvolutionGrantsQuery>(req);
        const grants = await this.evolutionsService.listGrants(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ grants });
    };
    revokeGrant = async (req: Request, res: Response): Promise<Response> => {
        const { grantId } = req.params as { grantId: string };
        await this.evolutionsService.revokeGrant(grantId, req.user.id);
        return res.status(204).send();
    };
    listDepartments = async (req: Request, res: Response): Promise<Response> => {
        const departments = await this.evolutionsService.listAvailableDepartments(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ departments });
    };
    listAuthors = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const authors = await this.evolutionsService.listAuthorsByPatient(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ authors });
    };
    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { limit, cursor, consultationType, departmentId, authorId, onlyMine, search, startDate, endDate } = getValidatedQuery<PatientClinicalEvolutionsListQuery>(req);
        const result = await this.evolutionsService.listByPatient(
            id,
            req.user.id,
            limit,
            {
                consultationType,
                departmentId,
                authorId,
                onlyMine,
                search,
                startDate,
                endDate,
            },
            cursor,
        );
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
    attendanceStatus = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.evolutionsService.getAttendanceStatus(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
    getImprovementLimit = async (req: Request, res: Response): Promise<Response> => {
        if (!this.textImprovementService) {
            throw new AppError(
                'Limite de uso da IA indisponível.',
                503,
                'AI_LIMIT_UNAVAILABLE',
            );
        }
        const limit = await this.textImprovementService.getImprovementLimit(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(limit);
    };
    improveText = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as ImproveClinicalEvolutionTextDTO;
        if (!this.textImprovementService) {
            throw new AppError(
                'Integração com IA não configurada. Defina GEMINI_API_KEY no servidor.',
                503,
                'AI_NOT_CONFIGURED',
            );
        }
        const result = await this.textImprovementService.improveText(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
    printByAuthor = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { authorId } = getValidatedQuery<PatientClinicalEvolutionsPrintQuery>(req);
        const result = await this.evolutionsService.listByAuthorForPrint(id, authorId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
    printOne = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const evolution = await this.evolutionsService.getForPrint(id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ evolution });
    };
    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const evolution = await this.evolutionsService.show(id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ evolution });
    };
    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as CreatePatientClinicalEvolutionDTO;
        const evolution = await this.evolutionsService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ evolution });
    };
    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const payload = req.body as UpdatePatientClinicalEvolutionDTO;
        const evolution = await this.evolutionsService.update(id, evolutionId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ evolution });
    };
    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        await this.evolutionsService.delete(id, evolutionId, req.user.id);
        return res.status(204).send();
    };
}
