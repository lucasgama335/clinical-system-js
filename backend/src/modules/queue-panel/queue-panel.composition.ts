import { auditLogsService, userPermissionsProvider } from '@/common/composition-root';
import {
    appointmentsRepository,
    departmentsRepository,
    patientsRepository,
    queuePanelRepository,
    userRepository,
} from '@/database/repositories';
import { AppointmentQueueSyncService } from './appointment-queue-sync.service';
import {
    QueueTicketsController,
    ServiceLocationsController,
    TvDisplaysController,
    TvPanelController,
} from './queue-panel.controller';
import { ServiceLocationsService } from './service-locations.service';
import { QueueTicketsService } from './queue-tickets.service';
import { TvPanelBroker } from './tv-panel.broker';
import { TvPanelService } from './tv-panel.service';
import { TvPairingStore } from './tv-panel.pairing-store';
import { TvDisplaysService } from './tv-displays.service';

export const tvPanelBroker = new TvPanelBroker();
const tvPairingStore = new TvPairingStore();

const serviceLocationsService = new ServiceLocationsService(
    queuePanelRepository,
    departmentsRepository,
    userRepository,
    tvPanelBroker,
    auditLogsService,
);

const tvDisplaysService = new TvDisplaysService(
    queuePanelRepository,
    departmentsRepository,
    tvPairingStore,
    tvPanelBroker,
    auditLogsService,
);

const queueTicketsService = new QueueTicketsService(
    queuePanelRepository,
    appointmentsRepository,
    patientsRepository,
    userRepository,
    departmentsRepository,
    userPermissionsProvider,
    tvPanelBroker,
    auditLogsService,
);

const tvPanelService = new TvPanelService(queuePanelRepository, tvPairingStore);

export const appointmentQueueSync = new AppointmentQueueSyncService(
    queuePanelRepository,
    tvPanelBroker,
    auditLogsService,
);

export const serviceLocationsController = new ServiceLocationsController(serviceLocationsService);
export const tvDisplaysController = new TvDisplaysController(tvDisplaysService);
export const queuePanelController = new QueueTicketsController(queueTicketsService);
export const tvPanelController = new TvPanelController(tvPanelService, tvPanelBroker);
