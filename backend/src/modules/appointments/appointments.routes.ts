import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { appointmentsController } from './appointments.composition';
import { appointmentsLimiters } from './appointments.limiters';
import { appointmentGrantIdParamSchema, createAppointmentGrantSchema, listAppointmentGrantsQuerySchema } from './schemas/appointment-grants.schemas';
import {
    appointmentsConflictsQuerySchema,
    appointmentsListQuerySchema,
    appointmentsSummaryQuerySchema,
    createAppointmentSchema,
    updateAppointmentSchema,
    updateAppointmentStatusSchema,
} from './schemas/appointments.schemas';

export const appointmentsRoutes = Router();

appointmentsRoutes.get('/access', appointmentsLimiters.readUser.middleware, appointmentsController.access);
appointmentsRoutes.get('/in-progress', appointmentsLimiters.readUser.middleware, appointmentsController.activeAttendance);
appointmentsRoutes.get('/waiting-queue', appointmentsLimiters.readUser.middleware, appointmentsController.waitingQueue);

appointmentsRoutes.get(
    '/grants',
    authorize([PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE]),
    appointmentsLimiters.readUser.middleware,
    validateQueryMiddleware(listAppointmentGrantsQuerySchema),
    appointmentsController.listGrants,
);

appointmentsRoutes.post(
    '/grants',
    authorize([PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE]),
    appointmentsLimiters.writeUser.middleware,
    validateDataMiddleware(createAppointmentGrantSchema),
    appointmentsController.createGrant,
);

appointmentsRoutes.delete(
    '/grants/:grantId',
    authorize([PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE]),
    appointmentsLimiters.deleteUser.middleware,
    validateParamsMiddleware(appointmentGrantIdParamSchema),
    appointmentsController.revokeGrant,
);

appointmentsRoutes.get('/', appointmentsLimiters.readUser.middleware, validateQueryMiddleware(appointmentsListQuerySchema), appointmentsController.list);

appointmentsRoutes.get('/summary', appointmentsLimiters.readUser.middleware, validateQueryMiddleware(appointmentsSummaryQuerySchema), appointmentsController.summary);

appointmentsRoutes.get('/professionals', appointmentsLimiters.readUser.middleware, appointmentsController.professionals);

appointmentsRoutes.get('/conflicts', appointmentsLimiters.readUser.middleware, validateQueryMiddleware(appointmentsConflictsQuerySchema), appointmentsController.conflicts);

appointmentsRoutes.get('/:id', appointmentsLimiters.readUser.middleware, validateParamsMiddleware(idParamSchema), appointmentsController.show);

appointmentsRoutes.post('/', appointmentsLimiters.writeUser.middleware, validateDataMiddleware(createAppointmentSchema), appointmentsController.create);

appointmentsRoutes.patch(
    '/:id',
    appointmentsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateAppointmentSchema),
    appointmentsController.update,
);

appointmentsRoutes.patch(
    '/:id/status',
    appointmentsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateAppointmentStatusSchema),
    appointmentsController.updateStatus,
);

appointmentsRoutes.post(
    '/:id/whatsapp-confirmation/preview',
    appointmentsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    appointmentsController.whatsappConfirmationPreview,
);

appointmentsRoutes.post(
    '/:id/whatsapp-confirmation/send',
    authorize([PERMISSIONS.WHATSAPP_MESSAGES_SEND]),
    appointmentsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    appointmentsController.whatsappConfirmationSend,
);

appointmentsRoutes.delete('/:id', appointmentsLimiters.deleteUser.middleware, validateParamsMiddleware(idParamSchema), appointmentsController.delete);
