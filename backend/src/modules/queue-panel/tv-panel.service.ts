import { AppError } from '@/common/exceptions/AppError';
import { hashToken } from '@/common/utils/hash-token';
import type { IQueuePanelRepository } from './queue-panel.repository';
import type {
    QueueTicketRecord,
    TvDisplayDeviceRecord,
    TvDisplayRecord,
    TvDisplayView,
    TvPanelCallItem,
    TvPanelSnapshot,
    TvPanelUpcomingItem,
    TvPairingRequestResult,
} from './queue-panel.types';
import { formatPatientLabel, toClinicIsoDate } from './queue-panel.utils';
import type { TvPairingStore } from './tv-panel.pairing-store';

const PRIORITY_RANK: Record<QueueTicketRecord['priority'], number> = {
    urgent: 0,
    priority: 1,
    normal: 2,
};

export interface AuthenticatedTvDevice {
    device: TvDisplayDeviceRecord;
    display: TvDisplayRecord;
}

export class TvPanelService {
    constructor(
        private readonly repository: IQueuePanelRepository,
        private readonly pairingStore: TvPairingStore,
    ) {}

    async requestPairing(): Promise<TvPairingRequestResult> {
        const record = await this.pairingStore.createPairing();
        return {
            pairingId: record.pairingId,
            pairingCode: record.pairingCode,
            expiresAt: record.expiresAt,
        };
    }

    async getPairingStatus(pairingId: string): Promise<{ status: 'pending' | 'approved' | 'expired'; deviceToken?: string }> {
        const record =
            typeof this.pairingStore.consumeApproved === 'function'
                ? await this.pairingStore.consumeApproved(pairingId)
                : await this.pairingStore.findByPairingId(pairingId);
        if (!record) return { status: 'expired' };
        if (record.status === 'approved' && record.deviceToken) {
            return { status: 'approved', deviceToken: record.deviceToken };
        }
        return { status: 'pending' };
    }

    async authenticateDevice(token: string | null | undefined): Promise<AuthenticatedTvDevice> {
        const normalized = typeof token === 'string' ? token.trim() : '';
        if (!normalized) {
            throw new AppError('Dispositivo da TV não autorizado.', 401, 'TV_DEVICE_UNAUTHORIZED');
        }
        const row = await this.repository.findActiveTvDeviceByTokenHash(hashToken(normalized));
        if (!row || row.device.revokedAt) {
            throw new AppError('Dispositivo da TV não autorizado.', 401, 'TV_DEVICE_UNAUTHORIZED');
        }
        return { device: row.device, display: row.display };
    }

    async touchDevice(deviceId: string): Promise<void> {
        try {
            await this.repository.touchTvDisplayDevice(deviceId, new Date());
        } catch {
            // best effort
        }
    }

    async getSnapshot(token: string | null | undefined): Promise<TvPanelSnapshot> {
        const { device, display } = await this.authenticateDevice(token);
        await this.touchDevice(device.id);
        const displayView = await this.repository.findTvDisplayById(display.id);
        if (!displayView) {
            throw new AppError('Dispositivo da TV não autorizado.', 401, 'TV_DEVICE_UNAUTHORIZED');
        }
        return this.buildSnapshot(displayView);
    }

    private async buildSnapshot(display: TvDisplayView): Promise<TvPanelSnapshot> {
        const clinicDate = toClinicIsoDate(new Date());
        if (!display.isActive) {
            return {
                panel: {
                    id: display.id,
                    name: display.name,
                    patientDisplayMode: display.patientDisplayMode,
                    showProfessionalName: display.showProfessionalName,
                    showUpcomingQueue: display.showUpcomingQueue,
                    soundEnabled: display.soundEnabled,
                    ttsEnabled: display.ttsEnabled,
                    theme: display.theme,
                    footerMessage: display.footerMessage,
                    isActive: false,
                },
                clinicDate,
                serverTime: new Date().toISOString(),
                currentCall: null,
                recentCalls: [],
                upcomingQueue: [],
            };
        }
        const tickets = await this.repository.listQueueTickets({ clinicDate });
        const departmentIds = new Set(display.departmentIds);
        const locationIds = new Set(display.locationIds);

        const matchesDepartment = (ticket: QueueTicketRecord): boolean => departmentIds.size === 0 || (ticket.departmentId !== null && departmentIds.has(ticket.departmentId));
        const matchesLocationStrict = (ticket: QueueTicketRecord): boolean => locationIds.size === 0 || (ticket.locationId !== null && locationIds.has(ticket.locationId));
        const matchesLocationForWaiting = (ticket: QueueTicketRecord): boolean => ticket.locationId === null || locationIds.size === 0 || locationIds.has(ticket.locationId);

        const toCallItem = (ticket: QueueTicketRecord): TvPanelCallItem => ({
            id: ticket.id,
            ticketCode: ticket.ticketCode,
            priority: ticket.priority,
            patientLabel: formatPatientLabel(ticket.patientNameSnapshot, display.patientDisplayMode),
            locationName: ticket.locationNameSnapshot,
            professionalName: display.showProfessionalName ? ticket.professionalNameSnapshot : null,
            callCount: ticket.callCount,
            calledAt: (ticket.lastCalledAt ?? ticket.calledAt ?? ticket.updatedAt).toISOString(),
            isRecall: ticket.callCount > 1,
        });

        const calledTickets = tickets
            .filter((ticket) => ticket.status === 'called' && ticket.lastCalledAt !== null)
            .filter((ticket) => matchesDepartment(ticket) && matchesLocationStrict(ticket))
            .sort((a, b) => (b.lastCalledAt?.getTime() ?? 0) - (a.lastCalledAt?.getTime() ?? 0));

        const currentCallTicket = calledTickets[0] ?? null;
        const currentCall = currentCallTicket ? toCallItem(currentCallTicket) : null;

        const recentCalls = tickets
            .filter((ticket) => ticket.lastCalledAt !== null && ticket.status !== 'cancelled')
            .filter((ticket) => matchesDepartment(ticket) && matchesLocationStrict(ticket))
            .filter((ticket) => ticket.id !== currentCallTicket?.id)
            .sort((a, b) => (b.lastCalledAt?.getTime() ?? 0) - (a.lastCalledAt?.getTime() ?? 0))
            .slice(0, 5)
            .map(toCallItem);

        const upcomingQueue: TvPanelUpcomingItem[] = display.showUpcomingQueue
            ? tickets
                  .filter((ticket) => ticket.status === 'waiting')
                  .filter((ticket) => matchesDepartment(ticket) && matchesLocationForWaiting(ticket))
                  .sort((a, b) => {
                      const priorityDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
                      return priorityDiff !== 0 ? priorityDiff : a.sequenceNumber - b.sequenceNumber;
                  })
                  .slice(0, 12)
                  .map((ticket) => ({
                      id: ticket.id,
                      ticketCode: ticket.ticketCode,
                      priority: ticket.priority,
                      patientLabel: formatPatientLabel(ticket.patientNameSnapshot, display.patientDisplayMode),
                  }))
            : [];

        return {
            panel: {
                id: display.id,
                name: display.name,
                patientDisplayMode: display.patientDisplayMode,
                showProfessionalName: display.showProfessionalName,
                showUpcomingQueue: display.showUpcomingQueue,
                soundEnabled: display.soundEnabled,
                ttsEnabled: display.ttsEnabled,
                theme: display.theme,
                footerMessage: display.footerMessage,
                isActive: display.isActive,
            },
            clinicDate,
            serverTime: new Date().toISOString(),
            currentCall,
            recentCalls,
            upcomingQueue,
        };
    }
}
