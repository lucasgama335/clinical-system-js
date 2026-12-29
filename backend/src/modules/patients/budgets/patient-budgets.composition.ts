import { auditLogsService, patientAccessPolicy, uploadsService, userPermissionsProvider } from '@/common/composition-root';
import {
    budgetContractTemplatesRepository,
    clinicalServicesRepository,
    dentalFollowupsRepository,
    patientBudgetContractsRepository,
    patientBudgetsRepository,
    patientOdontogramRepository,
    patientsRepository,
    userRepository,
} from '@/database/repositories';
import { financialOrdersService } from '@/modules/financial/financial.composition';
import { DentalFollowupBudgetGateway } from '@/modules/dental-followups/dental-followups-budget.gateway';
import { documentSignatureService, patientTimelineService } from '@/modules/patients/patients.composition';
import { BudgetContractTemplatesController } from './budget-contract-templates.controller';
import { BudgetContractTemplatesService } from './budget-contract-templates.service';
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
    dentalFollowupGateway: new DentalFollowupBudgetGateway(dentalFollowupsRepository, userRepository, auditLogsService),
    odontogramRepository: patientOdontogramRepository,
});

export const patientBudgetsController = new PatientBudgetsController(patientBudgetsService);

export const budgetContractTemplatesService = new BudgetContractTemplatesService(
    budgetContractTemplatesRepository,
    auditLogsService,
);
export const budgetContractTemplatesController = new BudgetContractTemplatesController(budgetContractTemplatesService);
