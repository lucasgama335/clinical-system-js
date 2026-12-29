import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type {
    BudgetContractTemplatesListQuery,
    CreateBudgetContractTemplateDTO,
    UpdateBudgetContractTemplateDTO,
} from './budget-contract-templates.schemas';
import type { BudgetContractTemplatesService } from './budget-contract-templates.service';

export class BudgetContractTemplatesController {
    constructor(private readonly service: BudgetContractTemplatesService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<BudgetContractTemplatesListQuery>(req);
        const result = await this.service.list(query, req.user.id);
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const template = await this.service.show(id, req.user.id);
        return res.status(200).json({ template });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const dto = req.body as CreateBudgetContractTemplateDTO;
        const template = await this.service.create(dto, req.user.id);
        return res.status(201).json({ template });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const dto = req.body as UpdateBudgetContractTemplateDTO;
        const template = await this.service.update(id, dto, req.user.id);
        return res.status(200).json({ template });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.delete(id, req.user.id);
        return res.status(204).send();
    };
}
