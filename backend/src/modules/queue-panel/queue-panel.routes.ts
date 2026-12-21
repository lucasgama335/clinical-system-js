import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    queuePanelController,
    serviceLocationsController,
    tvDisplaysController,
} from './queue-panel.composition';
import { queuePanelLimiters } from './queue-panel.limiters';
import {
    queueTicketCallSchema,
    queueTicketCreateSchema,
    queueTicketStatusSchema,
    queueTicketsListQuerySchema,
    serviceLocationCreateSchema,
    serviceLocationsListQuerySchema,
    serviceLocationUpdateSchema,
    serviceLocationUserLinkSchema,
    serviceLocationUserOptionsQuerySchema,
    serviceLocationUserParamsSchema,
    tvDisplayCreateSchema,
    tvDisplayDeviceParamsSchema,
    tvDisplayPairSchema,
    tvDisplayUpdateSchema,
} from './queue-panel.schemas';

export const queuePanelRoutes = Router();

queuePanelRoutes.get(
    '/service-locations/my-link',
    queuePanelLimiters.readUser.middleware,
    serviceLocationsController.myLink,
);
queuePanelRoutes.get(
    '/service-locations/user-options',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.readUser.middleware,
    validateQueryMiddleware(serviceLocationUserOptionsQuerySchema),
    serviceLocationsController.listUserOptions,
);
queuePanelRoutes.put(
    '/service-locations/users/:userId',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(serviceLocationUserParamsSchema),
    validateDataMiddleware(serviceLocationUserLinkSchema),
    serviceLocationsController.setUserLink,
);
queuePanelRoutes.get(
    '/service-locations',
    authorizeAny([
        PERMISSIONS.QUEUE_SHOW,
        PERMISSIONS.QUEUE_MANAGE,
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_UPDATE,
        PERMISSIONS.TV_DISPLAYS_MANAGE,
    ]),
    queuePanelLimiters.readUser.middleware,
    validateQueryMiddleware(serviceLocationsListQuerySchema),
    serviceLocationsController.list,
);
queuePanelRoutes.post(
    '/service-locations',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateDataMiddleware(serviceLocationCreateSchema),
    serviceLocationsController.create,
);
queuePanelRoutes.patch(
    '/service-locations/:id',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(serviceLocationUpdateSchema),
    serviceLocationsController.update,
);
queuePanelRoutes.delete(
    '/service-locations/:id',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    serviceLocationsController.delete,
);

queuePanelRoutes.get(
    '/tv-displays',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.readUser.middleware,
    tvDisplaysController.list,
);
queuePanelRoutes.post(
    '/tv-displays',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateDataMiddleware(tvDisplayCreateSchema),
    tvDisplaysController.create,
);
queuePanelRoutes.patch(
    '/tv-displays/:id',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(tvDisplayUpdateSchema),
    tvDisplaysController.update,
);
queuePanelRoutes.delete(
    '/tv-displays/:id',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    tvDisplaysController.delete,
);
queuePanelRoutes.post(
    '/tv-displays/:id/pair',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(tvDisplayPairSchema),
    tvDisplaysController.pair,
);
queuePanelRoutes.get(
    '/tv-displays/:id/devices',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    tvDisplaysController.listDevices,
);
queuePanelRoutes.delete(
    '/tv-displays/:id/devices/:deviceId',
    authorize([PERMISSIONS.TV_DISPLAYS_MANAGE]),
    queuePanelLimiters.deleteUser.middleware,
    validateParamsMiddleware(tvDisplayDeviceParamsSchema),
    tvDisplaysController.revokeDevice,
);

queuePanelRoutes.get(
    '/queue/tickets',
    authorizeAny([PERMISSIONS.QUEUE_SHOW, PERMISSIONS.QUEUE_MANAGE]),
    queuePanelLimiters.readUser.middleware,
    validateQueryMiddleware(queueTicketsListQuerySchema),
    queuePanelController.list,
);
queuePanelRoutes.post(
    '/queue/tickets',
    authorize([PERMISSIONS.QUEUE_MANAGE]),
    queuePanelLimiters.writeUser.middleware,
    validateDataMiddleware(queueTicketCreateSchema),
    queuePanelController.create,
);
queuePanelRoutes.post(
    '/queue/tickets/:id/call',
    authorizeAny([PERMISSIONS.QUEUE_MANAGE, PERMISSIONS.APPOINTMENTS_UPDATE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(queueTicketCallSchema),
    queuePanelController.call,
);
queuePanelRoutes.patch(
    '/queue/tickets/:id/status',
    authorizeAny([PERMISSIONS.QUEUE_MANAGE, PERMISSIONS.APPOINTMENTS_UPDATE]),
    queuePanelLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(queueTicketStatusSchema),
    queuePanelController.updateStatus,
);
