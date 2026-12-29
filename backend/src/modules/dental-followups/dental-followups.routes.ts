import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { dentalFollowupsController } from './dental-followups.composition';
import { dentalFollowupsLimiters } from './dental-followups.limiters';
import {
    createDentalFollowupNoteSchema,
    createDentalFollowupSchema,
    createDentalLabelSchema,
    createDentalLaboratorySchema,
    dentalFollowupsListQuerySchema,
    dentalFollowupUnapprovedBudgetsQuerySchema,
    updateDentalFollowupLinksSchema,
    updateDentalFollowupSchema,
    updateDentalFollowupStageSchema,
    updateDentalLabelSchema,
    updateDentalLaboratorySchema,
} from './dental-followups.schemas';

export const dentalFollowupsRoutes = Router();

const READ_PERMISSIONS = [PERMISSIONS.DENTAL_FOLLOWUPS_SHOW, PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE];
const MANAGE_PERMISSIONS = [PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE];
const BUDGET_READ_PERMISSIONS = [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.BUDGETS_MANAGE_ALL];

dentalFollowupsRoutes.get(
    '/',
    authorizeAny(READ_PERMISSIONS),
    dentalFollowupsLimiters.readUser.middleware,
    validateQueryMiddleware(dentalFollowupsListQuerySchema),
    dentalFollowupsController.list,
);

dentalFollowupsRoutes.get(
    '/unapproved-budgets',
    authorizeAny(READ_PERMISSIONS),
    authorizeAny(BUDGET_READ_PERMISSIONS),
    dentalFollowupsLimiters.readUser.middleware,
    validateQueryMiddleware(dentalFollowupUnapprovedBudgetsQuerySchema),
    dentalFollowupsController.unapprovedBudgets,
);

dentalFollowupsRoutes.get('/options', authorizeAny(READ_PERMISSIONS), dentalFollowupsLimiters.readUser.middleware, dentalFollowupsController.options);

dentalFollowupsRoutes.post(
    '/',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateDataMiddleware(createDentalFollowupSchema),
    dentalFollowupsController.create,
);

dentalFollowupsRoutes.post(
    '/labels',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateDataMiddleware(createDentalLabelSchema),
    dentalFollowupsController.createLabel,
);

dentalFollowupsRoutes.patch(
    '/labels/:id',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateDentalLabelSchema),
    dentalFollowupsController.updateLabel,
);

dentalFollowupsRoutes.delete(
    '/labels/:id',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    dentalFollowupsController.deleteLabel,
);

dentalFollowupsRoutes.post(
    '/laboratories',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateDataMiddleware(createDentalLaboratorySchema),
    dentalFollowupsController.createLaboratory,
);

dentalFollowupsRoutes.patch(
    '/laboratories/:id',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateDentalLaboratorySchema),
    dentalFollowupsController.updateLaboratory,
);

dentalFollowupsRoutes.delete(
    '/laboratories/:id',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    dentalFollowupsController.deleteLaboratory,
);

dentalFollowupsRoutes.get('/summary/me', authorizeAny(READ_PERMISSIONS), dentalFollowupsLimiters.readUser.middleware, dentalFollowupsController.summary);

dentalFollowupsRoutes.get(
    '/:id',
    authorizeAny(READ_PERMISSIONS),
    dentalFollowupsLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    dentalFollowupsController.show,
);

dentalFollowupsRoutes.patch(
    '/:id',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateDentalFollowupSchema),
    dentalFollowupsController.update,
);

dentalFollowupsRoutes.patch(
    '/:id/stage',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateDentalFollowupStageSchema),
    dentalFollowupsController.updateStage,
);

dentalFollowupsRoutes.patch(
    '/:id/links',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateDentalFollowupLinksSchema),
    dentalFollowupsController.updateLinks,
);

dentalFollowupsRoutes.post(
    '/:id/notes',
    authorize(MANAGE_PERMISSIONS),
    dentalFollowupsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createDentalFollowupNoteSchema),
    dentalFollowupsController.addNote,
);
