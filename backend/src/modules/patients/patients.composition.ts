import { auditLogsService } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { patientsRepository } from '@/database/repositories';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

const patientsService = new PatientsService(patientsRepository, auditLogsService, redisClient);

export const patientsController = new PatientsController(patientsService);
