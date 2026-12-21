import { auditLogsService, metricsCacheService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { databaseInstance } from '@/database';
import { MetricsController } from './metrics.controller';
import { DrizzleMetricsRepository } from './repositories/metrics.repository';
import { MetricsService } from './services/metrics.service';

const metricsRepository = new DrizzleMetricsRepository(databaseInstance);

export const metricsService = new MetricsService(
    metricsRepository,
    userPermissionsProvider,
    auditLogsService,
    redisClient,
    metricsCacheService,
);

export const metricsController = new MetricsController(metricsService);
