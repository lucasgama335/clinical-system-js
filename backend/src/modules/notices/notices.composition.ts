import { auditLogsService } from '@/common/composition-root';
import { noticesRepository } from '@/database/repositories';
import { NoticesController } from './notices.controller';
import { NoticesService } from './notices.service';

export const noticesService = new NoticesService(noticesRepository, auditLogsService);

export const noticesController = new NoticesController(noticesService);
