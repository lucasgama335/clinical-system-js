import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { DepartmentsService } from './departments.service';
import { DepartmentsListQuery } from './schemas/departments.schemas';

export class DepartmentsController {
    constructor(private readonly departmentsService: DepartmentsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, name, startDate, endDate } = getValidatedQuery<DepartmentsListQuery>(req);
        const filters = { name, startDate, endDate };

        const departments = await this.departmentsService.list(page, limit, undefined, filters);

        return res.status(200).json(departments);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };

        const department = await this.departmentsService.show(id);

        return res.status(200).json({ department });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const data = { ...req.body, createdById: req.user.id };

        const department = await this.departmentsService.create(data, req.user.id);

        return res.status(201).json({ department });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };

        const department = await this.departmentsService.update(id, req.body, req.user.id);

        return res.status(200).json({ department });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };

        await this.departmentsService.delete(id, req.user.id);

        return res.status(204).send();
    };
}
