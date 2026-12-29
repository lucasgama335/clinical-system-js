import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import type { NoticesListQuery } from './notices.schemas';
import { NoticesService } from './notices.service';
import type { CreateNoticeInput, UpdateNoticeInput } from './types/notices.types';

export class NoticesController {
    constructor(private readonly noticesService: NoticesService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, isActive, isBlocking } = getValidatedQuery<NoticesListQuery>(req);
        const result = await this.noticesService.list(page, limit, { search, isActive, isBlocking });
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const notice = await this.noticesService.show(id);
        return res.status(200).json({ notice });
    };

    audienceOptions = async (_req: Request, res: Response): Promise<Response> => {
        const options = await this.noticesService.audienceOptions();
        return res.status(200).json(options);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const notice = await this.noticesService.create(req.body as CreateNoticeInput, req.user.id);
        return res.status(201).json({ notice });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const notice = await this.noticesService.update(id, req.body as UpdateNoticeInput, req.user.id);
        return res.status(200).json({ notice });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.noticesService.delete(id, req.user.id);
        return res.status(204).send();
    };

    listMine = async (req: Request, res: Response): Promise<Response> => {
        const notices = await this.noticesService.listMine(req.user.id);
        return res.status(200).json({ notices });
    };

    markMineViewed = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const notice = await this.noticesService.markMineViewed(id, req.user.id);
        return res.status(200).json({ notice });
    };
}
