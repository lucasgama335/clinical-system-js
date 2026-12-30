import { auditLogsService, metricsCacheService, patientAccessPolicy, storageProvider, uploadsService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { databaseInstance } from '@/database';
import {
    appointmentsRepository,
    departmentsRepository,
    patientAccessGrantsRepository,
    patientAnthropometryRepository,
    patientBudgetsRepository,
    patientClinicalEvolutionGrantsRepository,
    patientClinicalEvolutionsRepository,
    patientClinicalProfileRepository,
    patientDocumentsRepository,
    patientFilesRepository,
    patientOdontogramRepository,
    patientsRepository,
    patientTomographiesRepository,
    userDepartmentsRepository,
    userRepository,
} from '@/database/repositories';
import { env } from '@/env';
import { GeminiClient } from '@/modules/ai/gemini.client';
import { documentSignatureService, documentSignaturesController } from '@/modules/document-signatures/document-signatures.composition';
import { PatientAnthropometryController } from './anthropometry/patient-anthropometry.controller';
import { PatientAnthropometryService } from './anthropometry/patient-anthropometry.service';
import { ClinicalEvolutionTextImprovementService } from './clinical-evolutions/clinical-evolution-text-improvement.service';
import { PatientClinicalEvolutionsController } from './clinical-evolutions/patient-clinical-evolutions.controller';
import { PatientClinicalEvolutionsService } from './clinical-evolutions/patient-clinical-evolutions.service';
import { PatientClinicalProfileController } from './clinical-profile/patient-clinical-profile.controller';
import { PatientClinicalProfileService } from './clinical-profile/patient-clinical-profile.service';
import { PatientDocumentsController } from './documents/patient-documents.controller';
import { PatientDocumentsService } from './documents/patient-documents.service';
import { PatientFilesController } from './files/patient-files.controller';
import { PatientFilesService } from './files/patient-files.service';
import { PatientAccessGrantsController } from './grants/patient-access-grants.controller';
import { PatientAccessGrantsService } from './grants/patient-access-grants.service';
import { PatientOdontogramController } from './odontogram/patient-odontogram.controller';
import { PatientOdontogramService } from './odontogram/patient-odontogram.service';
import { EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT, patientsLimiters } from './patients.limiters';
import { PatientsController } from './registration/patients.controller';
import { PatientsService } from './registration/patients.service';
import { PatientActivityTracker } from './shared/patient-activity-tracker';
import { patientTimelineController, patientTimelineService } from './timeline/patient-timeline.composition';
import { PatientTomographiesController } from './tomographies/patient-tomographies.controller';
import { PatientTomographiesService } from './tomographies/patient-tomographies.service';

export { documentSignatureService, documentSignaturesController, patientAccessPolicy, patientTimelineController, patientTimelineService };
export const patientActivityTracker = new PatientActivityTracker(databaseInstance, metricsCacheService);

const geminiClient = new GeminiClient({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    timeoutMs: env.GEMINI_REQUEST_TIMEOUT_MS,
});
const clinicalEvolutionTextImprovementService = new ClinicalEvolutionTextImprovementService(
    patientsRepository,
    userPermissionsProvider,
    geminiClient,
    patientAccessPolicy,
    {
        limit: EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT.max,
        windowMs: EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT.windowMs,
        getStatus: (actorId: string) => patientsLimiters.improveEvolutionTextUser.getStatus(actorId),
    },
);
const patientsService = new PatientsService(
    patientsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    patientAccessPolicy,
    uploadsService,
    patientFilesRepository,
    patientTomographiesRepository,
    storageProvider,
);
const patientFilesService = new PatientFilesService(
    patientFilesRepository,
    patientsRepository,
    uploadsService,
    userPermissionsProvider,
    auditLogsService,
    patientTimelineService,
    userRepository,
    patientAccessPolicy,
);
export const patientFilesController = new PatientFilesController(patientFilesService);
const patientClinicalProfileService = new PatientClinicalProfileService(
    patientClinicalProfileRepository,
    patientsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    userPermissionsProvider,
    patientAccessPolicy,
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
    undefined,
    patientAccessPolicy,
    appointmentsRepository,
    patientActivityTracker,
    documentSignatureService,
    documentSignatureService,
);
const patientAccessGrantsService = new PatientAccessGrantsService(patientAccessGrantsRepository, patientsRepository, userRepository, userPermissionsProvider, auditLogsService);
const patientDocumentsService = new PatientDocumentsService(
    patientDocumentsRepository,
    patientsRepository,
    userPermissionsProvider,
    departmentsRepository,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    patientAccessPolicy,
    patientActivityTracker,
    documentSignatureService,
    documentSignatureService,
);
const patientOdontogramService = new PatientOdontogramService(
    patientOdontogramRepository,
    patientsRepository,
    userPermissionsProvider,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    patientAccessPolicy,
    patientActivityTracker,
    patientBudgetsRepository,
);
const patientAnthropometryService = new PatientAnthropometryService(
    patientAnthropometryRepository,
    patientsRepository,
    userPermissionsProvider,
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    patientAccessPolicy,
    patientActivityTracker,
);
export const patientTomographiesService = new PatientTomographiesService(
    patientTomographiesRepository,
    patientsRepository,
    userPermissionsProvider,
    storageProvider,
    {
        maxArchiveBytes: env.TOMOGRAPHY_MAX_ARCHIVE_BYTES,
        pendingTtlMinutes: env.TOMOGRAPHY_IMPORT_PENDING_TTL_MINUTES,
    },
    auditLogsService,
    redisClient,
    patientTimelineService,
    userRepository,
    patientAccessPolicy,
    patientActivityTracker,
);

export const patientsController = new PatientsController(patientsService);
export const patientClinicalProfileController = new PatientClinicalProfileController(patientClinicalProfileService);
export const patientClinicalEvolutionsController = new PatientClinicalEvolutionsController(patientClinicalEvolutionsService, clinicalEvolutionTextImprovementService);
export const patientAccessGrantsController = new PatientAccessGrantsController(patientAccessGrantsService);
export const patientDocumentsController = new PatientDocumentsController(patientDocumentsService);
export const patientOdontogramController = new PatientOdontogramController(patientOdontogramService);
export const patientAnthropometryController = new PatientAnthropometryController(patientAnthropometryService);
export const patientTomographiesController = new PatientTomographiesController(patientTomographiesService);
