import { auditLogsService, patientAccessPolicy, uploadsService, userPermissionsProvider } from '@/common/composition-root';
import {
    documentSignaturesRepository,
    patientBudgetContractsRepository,
    patientClinicalEvolutionGrantsRepository,
    patientClinicalEvolutionsRepository,
    patientDocumentsRepository,
    patientsRepository,
    userDepartmentsRepository,
    userRepository,
    whatsappOutboxRepository,
    whatsappSessionsRepository,
} from '@/database/repositories';
import { env } from '@/env';
import { patientTimelineService } from '@/modules/patients/timeline/patient-timeline.composition';
import { AutentiqueClient } from './autentique/autentique.client';
import { DocumentSignaturesController } from './document-signatures.controller';
import { DocumentSignatureService } from './document-signatures.service';

const autentiqueClient = new AutentiqueClient({
    token: env.AUTENTIQUE_API_TOKEN,
    apiUrl: env.AUTENTIQUE_API_URL,
    timeoutMs: env.AUTENTIQUE_REQUEST_TIMEOUT_MS,
});

export const documentSignatureService = new DocumentSignatureService({
    repository: documentSignaturesRepository,
    documentsRepository: patientDocumentsRepository,
    evolutionsRepository: patientClinicalEvolutionsRepository,
    budgetContractsRepository: patientBudgetContractsRepository,
    patientsRepository,
    usersRepository: userRepository,
    userPermissionsProvider,
    userDepartmentsRepository,
    evolutionGrantsRepository: patientClinicalEvolutionGrantsRepository,
    patientAccessPolicy,
    auditLogger: auditLogsService,
    timelineRecorder: patientTimelineService,
    uploadsService,
    autentiqueClient,
    outboxRepository: whatsappOutboxRepository,
    sessionsRepository: whatsappSessionsRepository,
    sandbox: env.AUTENTIQUE_SANDBOX === 'true',
});

export const documentSignaturesController = new DocumentSignaturesController(documentSignatureService);
