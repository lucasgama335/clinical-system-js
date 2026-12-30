import { authMiddleware, authenticatedUserApiLimiter, blockingNoticesMiddleware, consentsComplianceMiddleware, emailConfirmationMiddleware } from '@/common/composition-root';
import { env } from '@/env';
import { appointmentsRoutes } from '@/modules/appointments/appointments.routes';
import { appointmentConfirmationPublicRoutes } from '@/modules/appointments/confirmation/appointment-confirmation.public.routes';
import { authRoutes } from '@/modules/authentication/authentication.routes';
import { Router } from 'express';
import { auditLogsRoutes } from './modules/audit-logs/audit-logs.routes';
import { consentsRoutes } from './modules/consents/consents.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { dentalFollowupsRoutes } from './modules/dental-followups/dental-followups.routes';
import { documentSignaturesWebhookRoutes } from './modules/document-signatures/document-signatures.webhook.routes';
import { departmentsRoutes } from './modules/departments/departments.routes';
import { financialRoutes } from './modules/financial/financial.routes';
import { metricsRoutes } from './modules/metrics/metrics.routes';
import { noticesRoutes } from './modules/notices/notices.routes';
import { patientsRoutes } from './modules/patients/patients.routes';
import { patientTomographyFilesRoutes } from './modules/patients/tomographies/patient-tomography-files.routes';
import { permissionsRoutes } from './modules/permissions/permissions.routes';
import { queuePanelRoutes } from './modules/queue-panel/queue-panel.routes';
import { uploadsRoutes } from './modules/uploads/uploads.routes';
import { userAccessRoutes } from './modules/user-access/user-access.routes';
import { usersRoutes } from './modules/users/users.routes';
import { whatsappRoutes } from './modules/whatsapp/whatsapp.routes';

export const routes = Router();

const authRouteSubPath = env.AUTH_ROUTE_PREFIX.slice('/api'.length);

// Rotas públicas: confirmação de consulta pelo link enviado no WhatsApp (sem autenticação)
routes.use('/public/appointments/confirm', appointmentConfirmationPublicRoutes);
// Webhook público da Autentique (validação HMAC com corpo bruto)
routes.use('/public/webhooks/autentique', documentSignaturesWebhookRoutes);

routes.use(authRouteSubPath, authRoutes);
routes.use('/users', usersRoutes);
routes.use('/consents', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsRoutes);
// Rotas de avisos ficam acessíveis mesmo com aviso bloqueante pendente para permitir leitura e confirmação.
routes.use('/notices', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, noticesRoutes);
routes.use(
    '/departments',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    departmentsRoutes,
);
routes.use(
    '/permissions',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    permissionsRoutes,
);
routes.use(
    '/userAccess',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    userAccessRoutes,
);
routes.use(
    '/audit-logs',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    auditLogsRoutes,
);
// Streaming de instâncias DICOM e envio binário de arquivos grandes usam limitador próprio
// e ficam antes do limitador geral de /patients para não bloquear o carregamento de centenas de cortes.
const tomographyFilePathPattern = /^\/[^/]+\/tomographies\/[^/]+\/instances\/[^/]+\/file\/?$/;
routes.use(
    '/patients',
    authMiddleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    (req, res, next) => {
        if (req.method === 'GET' && tomographyFilePathPattern.test(req.path)) {
            next();
            return;
        }
        return blockingNoticesMiddleware(req, res, next);
    },
    (req, res, next) => {
        if (req.method === 'GET' && tomographyFilePathPattern.test(req.path)) {
            next();
            return;
        }
        return authenticatedUserApiLimiter.middleware(req, res, next);
    },
    patientTomographyFilesRoutes,
    patientsRoutes,
);
routes.use(
    '/appointments',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    appointmentsRoutes,
);
routes.use(
    '/dental-followups',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    dentalFollowupsRoutes,
);
routes.use(
    '/dashboard',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    dashboardRoutes,
);
routes.use(
    ['/service-locations', '/tv-displays', '/queue'],
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
);
routes.use(queuePanelRoutes);
routes.use(
    '/financial',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    financialRoutes,
);
routes.use('/metrics', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, blockingNoticesMiddleware, metricsRoutes);
routes.use('/uploads', authMiddleware, authenticatedUserApiLimiter.middleware, consentsComplianceMiddleware, blockingNoticesMiddleware, uploadsRoutes);
routes.use(
    '/whatsapp',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    blockingNoticesMiddleware,
    whatsappRoutes,
);
