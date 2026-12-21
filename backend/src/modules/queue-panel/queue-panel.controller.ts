import { getValidatedQuery } from '@/common/http/typed-request';
import { resolveRequestIp } from '@/common/utils/normalize-ip';
import { shouldUseSecureCookies } from '@/common/utils/set-refresh-token-cookie';
import { env } from '@/env';
import { CookieOptions, Request, Response } from 'express';
import type { ServiceLocationsService } from './service-locations.service';
import type { QueueTicketsService } from './queue-tickets.service';
import type {
    QueueTicketCallDTO,
    QueueTicketCreateDTO,
    QueueTicketStatusDTO,
    QueueTicketsListQuery,
    ServiceLocationCreateDTO,
    ServiceLocationUpdateDTO,
    ServiceLocationUserLinkDTO,
    ServiceLocationUserOptionsQuery,
    ServiceLocationsListQuery,
    TvDisplayCreateDTO,
    TvDisplayPairDTO,
    TvDisplayUpdateDTO,
} from './queue-panel.schemas';
import type { TvPanelBroker } from './tv-panel.broker';
import { TvPanelService } from './tv-panel.service';
import type { TvDisplaysService } from './tv-displays.service';

const TV_DEVICE_COOKIE_NAME = 'tvDeviceToken';
const TV_DEVICE_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

function getTvDeviceCookieOptions(): CookieOptions {
    return {
        httpOnly: true,
        secure: shouldUseSecureCookies(),
        sameSite: env.COOKIE_SAME_SITE,
        path: '/api/tv-panel',
        maxAge: TV_DEVICE_COOKIE_MAX_AGE_MS,
    };
}

function getDeviceRequestContext(req: Request): { ipAddress: string | null; userAgent: string | null } {
    const userAgentHeader = req.headers['user-agent'];
    return {
        ipAddress: resolveRequestIp(req),
        userAgent: typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 500) : null,
    };
}

export class ServiceLocationsController {
    constructor(private readonly service: ServiceLocationsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ServiceLocationsListQuery>(req);
        const locations = await this.service.list(query.onlyActive ?? false);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ locations });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as ServiceLocationCreateDTO;
        const location = await this.service.create(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ location });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as ServiceLocationUpdateDTO;
        const location = await this.service.update(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ location });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.delete(id, req.user.id);
        return res.status(204).send();
    };

    myLink = async (req: Request, res: Response): Promise<Response> => {
        const locationId = await this.service.getMyLinkedLocationId(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ locationId });
    };

    listUserOptions = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<ServiceLocationUserOptionsQuery>(req);
        const users = await this.service.listUserOptions(query.search);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ users });
    };

    setUserLink = async (req: Request, res: Response): Promise<Response> => {
        const { userId } = req.params as { userId: string };
        const payload = req.body as ServiceLocationUserLinkDTO;
        await this.service.setUserLink(userId, payload, req.user.id);
        return res.status(204).send();
    };
}

export class TvDisplaysController {
    constructor(private readonly service: TvDisplaysService) {}

    list = async (_req: Request, res: Response): Promise<Response> => {
        const displays = await this.service.list();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ displays });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as TvDisplayCreateDTO;
        const display = await this.service.create(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ display });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as TvDisplayUpdateDTO;
        const display = await this.service.update(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ display });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.service.delete(id, req.user.id);
        return res.status(204).send();
    };

    pair = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as TvDisplayPairDTO;
        const result = await this.service.pair(id, payload, req.user.id, getDeviceRequestContext(req));
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    listDevices = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const devices = await this.service.listDevices(id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ devices });
    };

    revokeDevice = async (req: Request, res: Response): Promise<Response> => {
        const { id, deviceId } = req.params as { id: string; deviceId: string };
        await this.service.revokeDevice(id, deviceId, req.user.id);
        return res.status(204).send();
    };
}

export class QueueTicketsController {
    constructor(private readonly service: QueueTicketsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<QueueTicketsListQuery>(req);
        const result = await this.service.list(query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as QueueTicketCreateDTO;
        const ticket = await this.service.issueTicket(payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ ticket });
    };

    call = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as QueueTicketCallDTO;
        const ticket = await this.service.callTicket(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ ticket });
    };

    updateStatus = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as QueueTicketStatusDTO;
        const ticket = await this.service.updateTicketStatus(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ ticket });
    };
}

export class TvPanelController {
    constructor(
        private readonly service: TvPanelService,
        private readonly broker: TvPanelBroker,
    ) {}

    requestPairing = async (_req: Request, res: Response): Promise<Response> => {
        const result = await this.service.requestPairing();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    pairingStatus = async (req: Request, res: Response): Promise<Response> => {
        const { pairingId } = req.params as { pairingId: string };
        const result = await this.service.getPairingStatus(pairingId);
        res.setHeader('Cache-Control', 'no-store');
        if (result.status === 'approved' && result.deviceToken) {
            res.cookie(TV_DEVICE_COOKIE_NAME, result.deviceToken, getTvDeviceCookieOptions());
            return res.status(200).json({ status: 'approved' });
        }
        return res.status(200).json({ status: result.status });
    };

    snapshot = async (req: Request, res: Response): Promise<Response> => {
        const token = req.cookies?.[TV_DEVICE_COOKIE_NAME] as string | undefined;
        const snapshot = await this.service.getSnapshot(token);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(snapshot);
    };

    stream = async (req: Request, res: Response): Promise<void> => {
        const token = req.cookies?.[TV_DEVICE_COOKIE_NAME] as string | undefined;
        const { device, display } = await this.service.authenticateDevice(token);
        void this.service.touchDevice(device.id);
        this.broker.registerConnection(req, res, { displayId: display.id, deviceId: device.id });
    };
}
