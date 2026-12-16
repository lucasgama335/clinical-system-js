import { normalizeUserAgent } from '@/common/http/middlewares/request-context-middleware';
import { getValidatedParams } from '@/common/http/typed-request';
import { resolveRequiredRequestIp } from '@/common/utils/normalize-ip';
import { Request, Response } from 'express';
import { ConsentsService } from './consents.service';
import { ConsentTypeParamDTO, RegisterConsentDTO, RegisterConsentsBatchDTO } from './schemas/consents.schemas';

export class ConsentsController {
    constructor(private readonly consentsService: ConsentsService) {}

    listPolicies = async (_req: Request, res: Response): Promise<Response> => {
        const policies = this.consentsService.getPolicies();

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ policies });
    };

    listMine = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.consentsService.getMyConsents(req.user.id);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    register = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body as RegisterConsentDTO;
        const ipAddress = resolveRequiredRequestIp(req);
        const userAgent = normalizeUserAgent(req.headers['user-agent']);

        const consent = await this.consentsService.registerConsent(req.user.id, data, ipAddress, userAgent);

        return res.status(201).json(consent);
    };

    registerBatch = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body as RegisterConsentsBatchDTO;
        const ipAddress = resolveRequiredRequestIp(req);
        const userAgent = normalizeUserAgent(req.headers['user-agent']);

        const overview = await this.consentsService.registerConsentsBatch(req.user.id, data, ipAddress, userAgent);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(overview);
    };

    revoke = async (req: Request, res: Response): Promise<Response> => {
        const { type } = getValidatedParams<ConsentTypeParamDTO>(req);

        const revoked = await this.consentsService.revokeMyConsent(req.user.id, type);

        return res.status(200).json(revoked);
    };

    listByUser = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };

        const result = await this.consentsService.getUserConsents(id, req.user.id);

        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
