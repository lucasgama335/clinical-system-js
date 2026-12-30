import { auditLogsService, noticesBlockingProvider } from '@/common/composition-root';
import { noticesRepository } from '@/database/repositories';
import { NoticesController } from './notices.controller';
import { NoticesService } from './notices.service';

export const noticesService = new NoticesService(noticesRepository, auditLogsService, undefined, noticesBlockingProvider);

export const noticesController = new NoticesController(noticesService);
