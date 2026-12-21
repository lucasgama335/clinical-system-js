import { auditLogsService, metricsCacheService, userPermissionsProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { appointmentGrantsRepository, appointmentsRepository, departmentsRepository, patientsRepository, userRepository } from '@/database/repositories';
import { patientAccessPolicy, patientActivityTracker, patientTimelineService } from '@/modules/patients/patients.composition';
import { appointmentQueueSync } from '@/modules/queue-panel/queue-panel.composition';
import { AppointmentGrantsService } from './appointment-grants.service';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';

const appointmentsService = new AppointmentsService(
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

export const appointmentsController = new AppointmentsController(appointmentsService, appointmentGrantsService);
