import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { NextFunction, Request, Response, Router } from 'express';
import { metricsController } from './metrics.composition';
import { metricsLimiters } from './metrics.limiters';
import {
    inactivePatientsExportQuerySchema,
    inactivePatientsListQuerySchema,
    inactivePatientsSummaryQuerySchema,
    metricsOverviewQuerySchema,
    metricsRankingQuerySchema,
} from './schemas/metrics.schemas';

export const metricsRoutes = Router();

function refreshLimiterIfRequested(req: Request, res: Response, next: NextFunction) {
    const refresh = (req.query as { refresh?: boolean } | undefined)?.refresh;
    if (refresh === true) {
        return metricsLimiters.refresh.middleware(req, res, next);
    }
    return next();
}

metricsRoutes.get(
    '/overview',
    authorize([PERMISSIONS.METRICS_SHOW]),
    metricsLimiters.readUser.middleware,
    validateQueryMiddleware(metricsOverviewQuerySchema),
    refreshLimiterIfRequested,
    metricsController.overview,
);

metricsRoutes.get(
    '/professionals',
    authorize([PERMISSIONS.METRICS_SHOW]),
    metricsLimiters.readUser.middleware,
    validateQueryMiddleware(metricsRankingQuerySchema),
    refreshLimiterIfRequested,
    metricsController.professionals,
);

metricsRoutes.get(
    '/departments',
    authorize([PERMISSIONS.METRICS_SHOW]),
    metricsLimiters.readUser.middleware,
    validateQueryMiddleware(metricsRankingQuerySchema),
    refreshLimiterIfRequested,
    metricsController.departments,
);

metricsRoutes.get(
    '/inactive-patients/summary',
    authorizeAny([PERMISSIONS.METRICS_SHOW, PERMISSIONS.METRICS_PATIENTS_INACTIVE]),
    metricsLimiters.inactiveReadUser.middleware,
    validateQueryMiddleware(inactivePatientsSummaryQuerySchema),
    refreshLimiterIfRequested,
    metricsController.inactiveSummary,
);

metricsRoutes.get(
    '/inactive-patients',
    authorize([PERMISSIONS.METRICS_PATIENTS_INACTIVE]),
    metricsLimiters.inactiveReadUser.middleware,
    validateQueryMiddleware(inactivePatientsListQuerySchema),
    refreshLimiterIfRequested,
    metricsController.inactivePatients,
);

metricsRoutes.get(
    '/inactive-patients/export',
    authorize([PERMISSIONS.METRICS_PATIENTS_INACTIVE, PERMISSIONS.METRICS_EXPORT]),
    metricsLimiters.export.middleware,
    validateQueryMiddleware(inactivePatientsExportQuerySchema),
    metricsController.inactivePatientsExport,
);
