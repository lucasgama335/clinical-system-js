import { auditLogsService, patientAccessPolicy, userPermissionsProvider } from '@/common/composition-root';
import {
    appointmentsRepository,
    dentalFollowupsRepository,
    dentalLabelsRepository,
    dentalLaboratoriesRepository,
    financialOrdersRepository,
    patientBudgetsRepository,
    patientsRepository,
    userRepository,
} from '@/database/repositories';
import { DentalFollowupsController } from './dental-followups.controller';
import { DentalFollowupsService } from './dental-followups.service';

export const dentalFollowupsService = new DentalFollowupsService({
    followupsRepository: dentalFollowupsRepository,
    labelsRepository: dentalLabelsRepository,
    laboratoriesRepository: dentalLaboratoriesRepository,
    patientsRepository,
    usersRepository: userRepository,
    appointmentsRepository,
    financialOrdersRepository,
    budgetsRepository: patientBudgetsRepository,
    userPermissionsProvider,
    patientAccessPolicy,
    auditLogger: auditLogsService,
});

export const dentalFollowupsController = new DentalFollowupsController(dentalFollowupsService);
