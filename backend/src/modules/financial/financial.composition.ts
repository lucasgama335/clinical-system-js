import { auditLogsService, metricsCacheService, userPermissionsProvider } from '@/common/composition-root';
import {
    appointmentGrantsRepository,
    appointmentServicesRepository,
    appointmentsRepository,
    clinicalServicesRepository,
    departmentsRepository,
    financialOrdersRepository,
    patientsRepository,
    paymentMethodsRepository,
    professionalCommissionsRepository,
    professionalPayoutsRepository,
    userRepository,
} from '@/database/repositories';
import { patientActivityTracker, patientTimelineService } from '@/modules/patients/patients.composition';
import { FinancialOrdersController } from './financial-orders.controller';
import { FinancialSettingsController } from './financial-settings.controller';
import { ProfessionalPayoutsController } from './professional-payouts.controller';
import { AppointmentServicesService } from './services/appointment-services.service';
import { ClinicalServicesService } from './services/clinical-services.service';
import { FinancialOrdersService } from './services/financial-orders.service';
import { PaymentMethodsService } from './services/payment-methods.service';
import { ProfessionalCommissionsService } from './services/professional-commissions.service';
import { ProfessionalPayoutsService } from './services/professional-payouts.service';

export const clinicalServicesService = new ClinicalServicesService(
    clinicalServicesRepository,
    departmentsRepository,
    userPermissionsProvider,
    auditLogsService,
);

export const paymentMethodsService = new PaymentMethodsService(
    paymentMethodsRepository,
    userPermissionsProvider,
    auditLogsService,
);

export const professionalCommissionsService = new ProfessionalCommissionsService(
    professionalCommissionsRepository,
    userPermissionsProvider,
    auditLogsService,
);

export const appointmentServicesService = new AppointmentServicesService(
    appointmentServicesRepository,
    financialOrdersRepository,
    clinicalServicesRepository,
    appointmentsRepository,
    appointmentGrantsRepository,
    userRepository,
    userPermissionsProvider,
    auditLogsService,
);

export const financialOrdersService = new FinancialOrdersService(
    financialOrdersRepository,
    clinicalServicesRepository,
    paymentMethodsRepository,
    professionalCommissionsRepository,
    appointmentsRepository,
    patientsRepository,
    userRepository,
    userPermissionsProvider,
    auditLogsService,
    patientTimelineService,
    departmentsRepository,
    patientActivityTracker,
    metricsCacheService,
);

export const financialSettingsController = new FinancialSettingsController(
    clinicalServicesService,
    paymentMethodsService,
    professionalCommissionsService,
);

export const financialOrdersController = new FinancialOrdersController(
    appointmentServicesService,
    financialOrdersService,
);

export const professionalPayoutsService = new ProfessionalPayoutsService(
    professionalPayoutsRepository,
    userPermissionsProvider,
    auditLogsService,
    metricsCacheService,
);

export const professionalPayoutsController = new ProfessionalPayoutsController(
    professionalPayoutsService,
);
