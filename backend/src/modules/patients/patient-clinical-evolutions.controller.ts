import { Request, Response } from 'express';
import { PatientClinicalEvolutionsService } from './patient-clinical-evolutions.service';
import { CreatePatientClinicalEvolutionDTO, PatientClinicalEvolutionsListQuery, UpdatePatientClinicalEvolutionDTO } from './schemas/patient-clinical-evolutions.schemas';

export class PatientClinicalEvolutionsController {
    constructor(private readonly evolutionsService: PatientClinicalEvolutionsService) {}

    listDepartments = async (req: Request, res: Response): Promise<Response> => {
        const departments = await this.evolutionsService.listAvailableDepartments(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ departments });
    };

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { limit, cursor, consultationType, departmentId, onlyMine, search, startDate, endDate } = req.query as unknown as PatientClinicalEvolutionsListQuery;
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
