import { authMiddleware, authenticatedUserApiLimiter, consentsComplianceMiddleware, emailConfirmationMiddleware } from '@/common/composition-root';
import { env } from '@/env';
import { authRoutes } from '@/modules/authentication/authentication.routes';
import { Router } from 'express';
import { auditLogsRoutes } from './modules/audit-logs/audit-logs.routes';
import { consentsRoutes } from './modules/consents/consents.routes';
import { departmentsRoutes } from './modules/departments/departments.routes';
import { patientsRoutes } from './modules/patients/patients.routes';
import { permissionsRoutes } from './modules/permissions/permissions.routes';
import { userAccessRoutes } from './modules/user-access/user-access.routes';
import { usersRoutes } from './modules/users/users.routes';

// Pluga as rotas dos módulos
export const routes = Router();

// Mantém a montagem do módulo de autenticação sincronizada com o `path` dos cookies (AUTH_ROUTE_PREFIX)
const authRouteSubPath = env.AUTH_ROUTE_PREFIX.slice('/api'.length);

// Módulos com regras mistas (rotas públicas e rotas autenticadas com/sem confirmação de e-mail)
routes.use(authRouteSubPath, authRoutes);
routes.use('/users', usersRoutes);

// Módulos de negócio: exigem sessão válida, limite por usuário autenticado e e-mail confirmado
routes.use('/consents', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsRoutes);
routes.use('/departments', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, departmentsRoutes);
routes.use('/permissions', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, permissionsRoutes);
routes.use('/userAccess', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, userAccessRoutes);
routes.use('/audit-logs', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, auditLogsRoutes);
routes.use('/patients', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, patientsRoutes);
