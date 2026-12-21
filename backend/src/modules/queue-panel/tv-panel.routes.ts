import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { Router } from 'express';
import { tvPanelController } from './queue-panel.composition';
import { queuePanelLimiters } from './queue-panel.limiters';
import { tvPairingStatusParamsSchema } from './queue-panel.schemas';

export const tvPanelRoutes = Router();

tvPanelRoutes.post('/pairing/request', queuePanelLimiters.tvPairingRequest.middleware, tvPanelController.requestPairing);
tvPanelRoutes.get(
    '/pairing/:pairingId/status',
    queuePanelLimiters.tvPairingStatus.middleware,
    validateParamsMiddleware(tvPairingStatusParamsSchema),
    tvPanelController.pairingStatus,
);
tvPanelRoutes.get('/snapshot', queuePanelLimiters.tvSnapshot.middleware, tvPanelController.snapshot);
tvPanelRoutes.get('/stream', queuePanelLimiters.tvStream.middleware, tvPanelController.stream);
