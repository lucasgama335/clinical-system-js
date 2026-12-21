import { auditLogsService, metricsCacheService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import {
    appointmentGrantsRepository,
    appointmentsRepository,
    departmentsRepository,
    patientsRepository,
    userRepository,
    whatsappOutboxRepository,
    whatsappSessionsRepository,
    whatsappTemplatesRepository,
} from '@/database/repositories';
import { patientAccessPolicy, patientActivityTracker, patientTimelineService } from '@/modules/patients/patients.composition';
import { appointmentQueueSync } from '@/modules/queue-panel/queue-panel.composition';
import { WhatsappAppointmentConfirmationService } from '@/modules/whatsapp/services/whatsapp-appointment-confirmation.service';
import { AppointmentGrantsService } from './appointment-grants.service';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';

export const appointmentsService = new AppointmentsService(
    appointmentsRepository,
    patientsRepository,
    userRepository,
    userPermissionsProvider,
    departmentsRepository,
    auditLogsService,
    patientTimelineService,
    appointmentGrantsRepository,
    redisClient,
    patientAccessPolicy,
    appointmentQueueSync,
    patientActivityTracker,
    metricsCacheService,
);

const appointmentGrantsService = new AppointmentGrantsService(appointmentGrantsRepository, userRepository, userPermissionsProvider, auditLogsService);

const whatsappAppointmentConfirmationService = new WhatsappAppointmentConfirmationService({
    templatesRepository: whatsappTemplatesRepository,
    patientsRepository,
    departmentsRepository,
    outboxRepository: whatsappOutboxRepository,
    sessionsRepository: whatsappSessionsRepository,
    auditLogger: auditLogsService,
});

export const appointmentsController = new AppointmentsController(appointmentsService, appointmentGrantsService, whatsappAppointmentConfirmationService);
