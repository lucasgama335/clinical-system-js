import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import {
    departmentsRepository,
    patientClinicalEvolutionGrantsRepository,
    patientClinicalEvolutionsRepository,
    patientClinicalProfileRepository,
    patientsRepository,
    patientTimelineRepository,
    userDepartmentsRepository,
    userRepository,
} from '@/database/repositories';
import { PatientClinicalEvolutionsController } from './patient-clinical-evolutions.controller';
import { PatientClinicalEvolutionsService } from './patient-clinical-evolutions.service';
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
    userDepartmentsRepository,
    patientClinicalEvolutionGrantsRepository,
);

const patientsService = new PatientsService(patientsRepository, auditLogsService, redisClient, patientTimelineService);

const patientClinicalProfileService = new PatientClinicalProfileService(
    patientClinicalProfileRepository,
    patientsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    userPermissionsProvider,
);

const patientClinicalEvolutionsService = new PatientClinicalEvolutionsService(
    patientClinicalEvolutionsRepository,
    patientsRepository,
    userPermissionsProvider,
    userDepartmentsRepository,
    departmentsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    patientClinicalEvolutionGrantsRepository,
);

export const patientsController = new PatientsController(patientsService);
export const patientTimelineController = new PatientTimelineController(patientTimelineService);
export const patientClinicalProfileController = new PatientClinicalProfileController(patientClinicalProfileService);
export const patientClinicalEvolutionsController = new PatientClinicalEvolutionsController(patientClinicalEvolutionsService);
