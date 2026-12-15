import { auditLogsService, userConsentsComplianceProvider } from '@/common/composition-root';
import { consentsRepository, userRepository } from '@/database/repositories';
import { ConsentsController } from './consents.controller';
import { ConsentsService } from './consents.service';

const consentsService = new ConsentsService(consentsRepository, userRepository, auditLogsService, userConsentsComplianceProvider);
export const consentsController = new ConsentsController(consentsService);
