import { getValidatedQuery } from '@/common/http/typed-request';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { Request, Response } from 'express';
import type { InactivePatientsExportQuery, InactivePatientsListQuery, InactivePatientsSummaryQuery, MetricsOverviewQuery, MetricsRankingQuery } from './schemas/metrics.schemas';
import type { MetricsService } from './services/metrics.service';

export class MetricsController {
    constructor(private readonly metricsService: MetricsService) {}

    overview = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<MetricsOverviewQuery>(req);
        const result = await this.metricsService.getOverview(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    professionals = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<MetricsRankingQuery>(req);
        const result = await this.metricsService.getRanking('professionals', query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    departments = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<MetricsRankingQuery>(req);
        const result = await this.metricsService.getRanking('departments', query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    inactiveSummary = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<InactivePatientsSummaryQuery>(req);
        const result = await this.metricsService.getInactiveSummary(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    inactivePatients = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<InactivePatientsListQuery>(req);
        const result = await this.metricsService.listInactivePatients(query, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    inactivePatientsExport = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<InactivePatientsExportQuery>(req);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="pacientes-inativos-${query.preset}-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200);
        try {
            for await (const chunk of this.metricsService.streamInactivePatientsCsv(query, req.user.id)) {
                if (req.destroyed || res.destroyed) {
                    break;
                }
                res.write(chunk);
            }
            if (!res.destroyed && !res.writableEnded) {
                res.end();
            }
        } catch (error) {
            if (!res.headersSent) {
                throw error;
            }
            logger.error({ err: error, userId: req.user.id }, '[MetricsController] Erro durante streaming de CSV de pacientes inativos.');
            Sentry.captureException(error);
            if (!res.destroyed) {
                res.destroy(error instanceof Error ? error : undefined);
            }
        }
        return res;
    };
}
