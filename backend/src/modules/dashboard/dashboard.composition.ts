import { patientAccessPolicy } from '@/common/composition-root';
import { databaseInstance } from '@/database';
import { DashboardController } from './dashboard.controller';
import { DrizzleDashboardRepository } from './dashboard.repository';
import { DashboardService } from './dashboard.service';

const dashboardRepository = new DrizzleDashboardRepository(databaseInstance);
const dashboardService = new DashboardService(dashboardRepository, patientAccessPolicy);

export const dashboardController = new DashboardController(dashboardService);
