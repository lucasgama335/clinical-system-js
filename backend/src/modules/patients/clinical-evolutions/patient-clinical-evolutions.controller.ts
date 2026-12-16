import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { PatientClinicalEvolutionsService } from './patient-clinical-evolutions.service';
import { CreateClinicalEvolutionGrantDTO, ListClinicalEvolutionGrantsQuery } from '../grants/patient-clinical-evolution-grants.schemas';
import { CreatePatientClinicalEvolutionDTO, PatientClinicalEvolutionsListQuery, UpdatePatientClinicalEvolutionDTO } from './patient-clinical-evolutions.schemas';

export class PatientClinicalEvolutionsController {
    constructor(private readonly evolutionsService: PatientClinicalEvolutionsService) {}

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

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { limit, cursor, consultationType, departmentId, onlyMine, search, startDate, endDate } = getValidatedQuery<PatientClinicalEvolutionsListQuery>(req);
        const result = await this.evolutionsService.listByPatient(
            id,
            req.user.id,
            limit,
            {
                consultationType,
                departmentId,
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
