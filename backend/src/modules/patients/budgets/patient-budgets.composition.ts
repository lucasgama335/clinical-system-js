import { auditLogsService, patientAccessPolicy, uploadsService, userPermissionsProvider } from '@/common/composition-root';
import {
    clinicalServicesRepository,
    patientBudgetContractsRepository,
    patientBudgetsRepository,
    patientOdontogramRepository,
    patientsRepository,
    userRepository,
} from '@/database/repositories';
import { financialOrdersService } from '@/modules/financial/financial.composition';
import { documentSignatureService, patientTimelineService } from '@/modules/patients/patients.composition';
import { PatientBudgetsController } from './patient-budgets.controller';
import { PatientBudgetsService } from './patient-budgets.service';

export const patientBudgetsService = new PatientBudgetsService({
    budgetsRepository: patientBudgetsRepository,
    contractsRepository: patientBudgetContractsRepository,
    patientsRepository,
    usersRepository: userRepository,
    clinicalServicesRepository,
    userPermissionsProvider,
    patientAccessPolicy,
    auditLogger: auditLogsService,
    timelineRecorder: patientTimelineService,
    signatureSummaryProvider: documentSignatureService,
    signatureDeleteGuard: documentSignatureService,
    uploadsService,
    financialOrderGateway: financialOrdersService,
    odontogramRepository: patientOdontogramRepository,
});

export const patientBudgetsController = new PatientBudgetsController(patientBudgetsService);
