import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { patientClinicalProfileRepository, patientsRepository, patientTimelineRepository, userRepository } from '@/database/repositories';
import { PatientClinicalProfileController } from './patient-clinical-profile.controller';
import { PatientClinicalProfileService } from './patient-clinical-profile.service';
import { PatientTimelineController } from './patient-timeline.controller';
import { PatientTimelineService } from './patient-timeline.service';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

export const patientTimelineService = new PatientTimelineService(
    patientTimelineRepository,
    patientsRepository,
    userPermissionsProvider,
    auditLogsService,
    redisClient,
    userRepository,
);

const patientsService = new PatientsService(patientsRepository, auditLogsService, redisClient, patientTimelineService);

const patientClinicalProfileService = new PatientClinicalProfileService(
    patientClinicalProfileRepository,
    patientsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
);

export const patientsController = new PatientsController(patientsService);
export const patientTimelineController = new PatientTimelineController(patientTimelineService);
export const patientClinicalProfileController = new PatientClinicalProfileController(patientClinicalProfileService);
