import { auditLogsService, patientAccessPolicy, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import {
    patientClinicalEvolutionGrantsRepository,
    patientsRepository,
    patientTimelineRepository,
    userDepartmentsRepository,
    userRepository,
} from '@/database/repositories';
import { PatientTimelineController } from './patient-timeline.controller';
import { PatientTimelineService } from './patient-timeline.service';

export const patientTimelineService = new PatientTimelineService(
    patientTimelineRepository,
    patientsRepository,
    userPermissionsProvider,
    auditLogsService,
    redisClient,
    userRepository,
    userDepartmentsRepository,
    patientClinicalEvolutionGrantsRepository,
    patientAccessPolicy,
);

export const patientTimelineController = new PatientTimelineController(patientTimelineService);
