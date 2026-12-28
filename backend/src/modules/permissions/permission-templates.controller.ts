import { getValidatedQuery } from '@/common/http/typed-request';
import type { Request, Response } from 'express';
import type {
    CreatePermissionTemplateDTO,
    PermissionTemplatesListQuery,
    UpdatePermissionTemplateDTO,
} from './schemas/permissions.schemas';
import type { PermissionTemplatesService } from './permission-templates.service';

export class PermissionTemplatesController {
    constructor(private readonly permissionTemplatesService: PermissionTemplatesService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search } = getValidatedQuery<PermissionTemplatesListQuery>(req);
        const result = await this.permissionTemplatesService.list(page, limit, { search });
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const template = await this.permissionTemplatesService.show(id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ template });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const template = await this.permissionTemplatesService.create(req.body as CreatePermissionTemplateDTO, req.user.id);
        return res.status(201).json({ template });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const template = await this.permissionTemplatesService.update(id, req.body as UpdatePermissionTemplateDTO, req.user.id);
        return res.status(200).json({ template });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.permissionTemplatesService.delete(id, req.user.id);
        return res.status(204).send();
    };
}
