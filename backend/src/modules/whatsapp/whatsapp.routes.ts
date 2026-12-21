import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    createWhatsappAutomationRuleSchema,
    createWhatsappCampaignSchema,
    createWhatsappTemplateSchema,
    updateWhatsappCampaignSchema,
    whatsappCampaignEstimateSchema,
    templateValidationBodySchema,
    updateWhatsappAutomationRuleSchema,
    updateWhatsappSessionSettingsSchema,
    updateWhatsappTemplateSchema,
    whatsappMessagesListQuerySchema,
    whatsappMetricsSummaryQuerySchema,
    whatsappPauseSchema,
    whatsappTemplatePreviewBodySchema,
    whatsappTemplatesListQuerySchema,
    whatsappTestMessageSchema,
} from './whatsapp.schemas';
import { whatsappController } from './whatsapp.composition';
import { whatsappLimiters } from './whatsapp.limiters';

export const whatsappRoutes = Router();

whatsappRoutes.get('/session', authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]), whatsappLimiters.readUser.middleware, whatsappController.getSession);
whatsappRoutes.get(
    '/session/status',
    authorizeAny([PERMISSIONS.DASHBOARD_ADMIN, PERMISSIONS.WHATSAPP_SESSION_MANAGE]),
    whatsappLimiters.readUser.middleware,
    whatsappController.getConnectionStatus,
);
whatsappRoutes.patch(
    '/session/settings',
    authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]),
    whatsappLimiters.sessionUser.middleware,
    validateDataMiddleware(updateWhatsappSessionSettingsSchema),
    whatsappController.updateSettings,
);
whatsappRoutes.post('/session/connect', authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]), whatsappLimiters.sessionUser.middleware, whatsappController.connect);
whatsappRoutes.post(
    '/session/pause',
    authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]),
    whatsappLimiters.sessionUser.middleware,
    validateDataMiddleware(whatsappPauseSchema),
    whatsappController.pause,
);
whatsappRoutes.post('/session/resume', authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]), whatsappLimiters.sessionUser.middleware, whatsappController.resume);
whatsappRoutes.post('/session/logout', authorize([PERMISSIONS.WHATSAPP_SESSION_MANAGE]), whatsappLimiters.sessionUser.middleware, whatsappController.logout);
whatsappRoutes.post(
    '/session/test-message',
    authorize([PERMISSIONS.WHATSAPP_MESSAGES_SEND]),
    whatsappLimiters.sessionUser.middleware,
    validateDataMiddleware(whatsappTestMessageSchema),
    whatsappController.sendTestMessage,
);

whatsappRoutes.get('/automation-rules', authorize([PERMISSIONS.WHATSAPP_RULES_MANAGE]), whatsappLimiters.readUser.middleware, whatsappController.listAutomationRules);
whatsappRoutes.post(
    '/automation-rules',
    authorize([PERMISSIONS.WHATSAPP_RULES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateDataMiddleware(createWhatsappAutomationRuleSchema),
    whatsappController.createAutomationRule,
);
whatsappRoutes.patch(
    '/automation-rules/:id',
    authorize([PERMISSIONS.WHATSAPP_RULES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateWhatsappAutomationRuleSchema),
    whatsappController.updateAutomationRule,
);
whatsappRoutes.delete(
    '/automation-rules/:id',
    authorize([PERMISSIONS.WHATSAPP_RULES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.deleteAutomationRule,
);

whatsappRoutes.get(
    '/options',
    authorizeAny([PERMISSIONS.WHATSAPP_RULES_MANAGE, PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.readUser.middleware,
    whatsappController.getFilterOptions,
);

whatsappRoutes.get(
    '/messages',
    authorize([PERMISSIONS.WHATSAPP_MESSAGES_SHOW]),
    whatsappLimiters.readUser.middleware,
    validateQueryMiddleware(whatsappMessagesListQuerySchema),
    whatsappController.listMessages,
);
whatsappRoutes.post(
    '/messages/:id/cancel',
    authorize([PERMISSIONS.WHATSAPP_MESSAGES_SHOW, PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.cancelMessage,
);
whatsappRoutes.get(
    '/metrics/summary',
    authorize([PERMISSIONS.WHATSAPP_MESSAGES_SHOW]),
    whatsappLimiters.readUser.middleware,
    validateQueryMiddleware(whatsappMetricsSummaryQuerySchema),
    whatsappController.metricsSummary,
);

whatsappRoutes.post(
    '/campaigns/estimate',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.readUser.middleware,
    validateDataMiddleware(whatsappCampaignEstimateSchema),
    whatsappController.estimateCampaign,
);
whatsappRoutes.get('/campaigns', authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]), whatsappLimiters.readUser.middleware, whatsappController.listCampaigns);
whatsappRoutes.get(
    '/campaigns/:id',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.getCampaign,
);
whatsappRoutes.post(
    '/campaigns',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateDataMiddleware(createWhatsappCampaignSchema),
    whatsappController.createCampaign,
);
whatsappRoutes.patch(
    '/campaigns/:id',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateWhatsappCampaignSchema),
    whatsappController.updateCampaign,
);
whatsappRoutes.post(
    '/campaigns/:id/start',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.sessionUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.startCampaign,
);
whatsappRoutes.post(
    '/campaigns/:id/pause',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.sessionUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.pauseCampaign,
);
whatsappRoutes.post(
    '/campaigns/:id/cancel',
    authorize([PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.sessionUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.cancelCampaign,
);

whatsappRoutes.get(
    '/templates',
    authorizeAny([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE, PERMISSIONS.WHATSAPP_RULES_MANAGE, PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]),
    whatsappLimiters.readUser.middleware,
    validateQueryMiddleware(whatsappTemplatesListQuerySchema),
    whatsappController.listTemplates,
);
whatsappRoutes.post(
    '/templates',
    authorize([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateDataMiddleware(createWhatsappTemplateSchema),
    whatsappController.createTemplate,
);
whatsappRoutes.post(
    '/templates/validate',
    authorize([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]),
    whatsappLimiters.readUser.middleware,
    validateDataMiddleware(templateValidationBodySchema),
    whatsappController.validateTemplate,
);
whatsappRoutes.post(
    '/templates/:id/preview',
    authorize([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]),
    whatsappLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(whatsappTemplatePreviewBodySchema),
    whatsappController.previewTemplate,
);
whatsappRoutes.patch(
    '/templates/:id',
    authorize([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateWhatsappTemplateSchema),
    whatsappController.updateTemplate,
);
whatsappRoutes.delete(
    '/templates/:id',
    authorize([PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]),
    whatsappLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    whatsappController.deleteTemplate,
);
