import { CLINIC_TIMEZONE } from '@/modules/patients/registration/patients.schemas';
import type {
    QueueTicketPriority,
    QueueTicketRecord,
    QueueTicketSummary,
    TvPatientDisplayMode,
} from './queue-panel.types';

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function toClinicIsoDate(date: Date): string {
    return clinicDateFormatter.format(date);
}

export function deriveTicketPrefix(priority: QueueTicketPriority): string {
    if (priority === 'priority') return 'P';
    if (priority === 'urgent') return 'U';
    return 'N';
}

export function formatPatientLabel(
    patientName: string | null,
    mode: TvPatientDisplayMode,
): string | null {
    const trimmed = patientName?.trim() ?? '';
    if (!trimmed) return null;
    if (mode === 'ticket_only') return null;
    if (mode === 'full_name') return trimmed;

    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;

    if (mode === 'initials') {
        return words
            .slice(0, 4)
            .map((word) => `${word.charAt(0).toUpperCase()}.`)
            .join(' ');
    }

    const first = words[0] ?? '';
    if (words.length === 1) return first;
    const lastInitial = (words[words.length - 1] ?? '').charAt(0).toUpperCase();
    return `${first} ${lastInitial}.`;
}

export function toQueueTicketSummary(record: QueueTicketRecord): QueueTicketSummary {
    return {
        id: record.id,
        ticketCode: record.ticketCode,
        priority: record.priority,
        status: record.status,
        callCount: record.callCount,
        locationName: record.locationNameSnapshot,
    };
}
