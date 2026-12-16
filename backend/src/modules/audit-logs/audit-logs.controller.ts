import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogsListQuery } from './schemas/audit-logs.schemas';

export class AuditLogsController {
    constructor(private readonly auditLogsService: AuditLogsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { limit, cursor, actorId, subjectId, entityType, entityId, action, status, startDate, endDate } = getValidatedQuery<AuditLogsListQuery>(req);

        const result = await this.auditLogsService.list(
            limit,
            {
                actorId,
                subjectId,
                entityType,
                entityId,
                action,
                status,
                startDate,
                endDate,
            },
            cursor,
        );

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
