import type { ApiAppointment, AppointmentStatus, AppointmentType } from '../types';

export const DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
    scheduled: 'Agendado',
    rescheduled: 'Remarcado',
    confirmed: 'Confirmado',
    waiting_room: 'Aguardando Atendimento',
    in_progress: 'Em Atendimento',
    completed: 'Atendido',
    cancelled: 'Cancelado',
    no_show: 'Não Compareceu',
    waitlist: 'Lista de Espera',
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno Autorizado',
};

export const ALL_APPOINTMENT_STATUSES: readonly AppointmentStatus[] = [
    'scheduled',
    'rescheduled',
    'confirmed',
    'waiting_room',
    'in_progress',
    'completed',
    'no_show',
    'cancelled',
    'waitlist',
];

export const ALL_APPOINTMENT_TYPES: readonly AppointmentType[] = [
    'consultation',
    'follow_up',
    'evaluation',
    'procedure',
    'exam',
    'overbooking',
    'authorized_follow_up',
];

export function toIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function parseIsoDate(isoDate: string): Date {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d, 12, 0, 0, 0);
}

const clinicTodayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function getTodayIsoDate(reference: Date = new Date()): string {
    return clinicTodayFormatter.format(reference);
}

const clinicTime24Formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

/**
 * Sugere um horário futuro para um novo agendamento.
 * Para datas futuras (ou passadas), mantém o padrão histórico de 09:00.
 * Para o dia atual, escolhe a próxima marca de 30 minutos ainda no futuro
 * (ou o dia seguinte às 09:00 quando não houver mais margem no dia).
 */
export function getDefaultAppointmentSlot(
    dateIso: string,
    now: Date = new Date(),
): { date: string; startTime: string } {
    const todayIso = getTodayIsoDate(now);
    if (dateIso !== todayIso) {
        return { date: dateIso, startTime: '09:00' };
    }

    const parts = clinicTime24Formatter.formatToParts(now);
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 9);
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
    const currentMinutes = hour * 60 + minute;
    let nextStartMinutes = Math.ceil((currentMinutes + 1) / 30) * 30;
    let nextDate = dateIso;

    if (nextStartMinutes > 23 * 60) {
        nextDate = addDaysIso(todayIso, 1);
        nextStartMinutes = 9 * 60;
    }

    const nextHour = String(Math.floor(nextStartMinutes / 60)).padStart(2, '0');
    const nextMinute = String(nextStartMinutes % 60).padStart(2, '0');
    return { date: nextDate, startTime: `${nextHour}:${nextMinute}` };
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
    const date = parseIsoDate(isoDate);
    date.setDate(date.getDate() + deltaDays);
    return toIsoDate(date);
}

export function addMonthsIso(isoDate: string, deltaMonths: number): string {
    const date = parseIsoDate(isoDate);
    date.setDate(1);
    date.setMonth(date.getMonth() + deltaMonths);
    return toIsoDate(date);
}

export function buildClinicIsoTimestamp(isoDate: string, timeHHmm: string): string {
    return `${isoDate.trim()}T${timeHHmm.trim()}:00.000-03:00`;
}

export function fromDateTimeLocalInputValue(localValue: string): string | undefined {
    const trimmed = localValue.trim();
    if (!trimmed) return undefined;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function timeToMinutes(time: string): number {
    const [hStr, mStr] = time.split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
    return h * 60 + m;
}

export function addMinutesToTime(time: string, minutesToAdd: number): string {
    const totalMinutes = timeToMinutes(time) + minutesToAdd;
    const clamped = Math.min(23 * 60 + 59, Math.max(0, totalMinutes));
    const h = String(Math.floor(clamped / 60)).padStart(2, '0');
    const m = String(clamped % 60).padStart(2, '0');
    return `${h}:${m}`;
}

export function getDurationMinutes(startTime: string, endTime: string): number {
    const diff = timeToMinutes(endTime) - timeToMinutes(startTime);
    return diff > 0 ? diff : 0;
}

export function formatDurationLabel(minutes: number): string {
    if (minutes <= 0) return '—';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours === 0) return `${mins} min`;
    if (mins === 0) return `${hours}h`;
    return `${hours}h${String(mins).padStart(2, '0')}`;
}

export function formatAttendanceDuration(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;

    if (hours > 0) {
        if (secs === 0) {
            return mins === 0 ? `${hours}h` : `${hours}h ${String(mins).padStart(2, '0')}m`;
        }
        return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    }
    if (mins > 0) {
        return secs === 0 ? `${mins} min` : `${mins}m ${String(secs).padStart(2, '0')}s`;
    }
    return `${secs}s`;
}

const clinicTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

export function formatClinicTimeFromIso(iso: string | null): string | null {
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return clinicTimeFormatter.format(date);
}

export interface WeekDayItem {
    iso: string;
    date: Date;
    dayShort: string;
    dayNumber: number;
    isToday: boolean;
}

export function getWeekDays(anchorIso: string): WeekDayItem[] {
    const anchor = parseIsoDate(anchorIso);
    const dayOfWeek = anchor.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(anchor);
    monday.setDate(anchor.getDate() + diffToMonday);

    const todayIso = getTodayIsoDate();
    const shortNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    return Array.from({ length: 7 }, (_, idx) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + idx);
        const iso = toIsoDate(d);
        return {
            iso,
            date: d,
            dayShort: shortNames[d.getDay()],
            dayNumber: d.getDate(),
            isToday: iso === todayIso,
        };
    });
}

export interface MonthCalendarCell {
    iso: string;
    dayNumber: number;
    inCurrentMonth: boolean;
    isToday: boolean;
}

export function getMonthCalendarCells(anchorIso: string): MonthCalendarCell[] {
    const anchor = parseIsoDate(anchorIso);
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstDay = new Date(year, month, 1, 12, 0, 0, 0);
    const lastDay = new Date(year, month + 1, 0, 12, 0, 0, 0);

    const startDow = firstDay.getDay();
    const leadingDays = startDow === 0 ? 6 : startDow - 1;
    const totalDaysInMonth = lastDay.getDate();
    const totalCells = Math.ceil((leadingDays + totalDaysInMonth) / 7) * 7;

    const gridStart = new Date(year, month, 1 - leadingDays, 12, 0, 0, 0);
    const todayIso = getTodayIsoDate();

    return Array.from({ length: totalCells }, (_, idx) => {
        const cellDate = new Date(gridStart);
        cellDate.setDate(gridStart.getDate() + idx);
        const iso = toIsoDate(cellDate);
        return {
            iso,
            dayNumber: cellDate.getDate(),
            inCurrentMonth: cellDate.getMonth() === month,
            isToday: iso === todayIso,
        };
    });
}

export function getMonthCalendarRange(anchorIso: string): { startDate: string; endDate: string } {
    const cells = getMonthCalendarCells(anchorIso);
    return {
        startDate: cells[0]?.iso ?? anchorIso,
        endDate: cells[cells.length - 1]?.iso ?? anchorIso,
    };
}

export function formatDayHeading(isoDate: string): string {
    const date = parseIsoDate(isoDate);
    const formatted = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    }).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatWeekRangeHeading(anchorIso: string): string {
    const days = getWeekDays(anchorIso);
    const first = days[0].date;
    const last = days[6].date;
    const firstStr = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: 'short',
    }).format(first);
    const lastStr = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(last);
    return `${firstStr} – ${lastStr}`;
}

export function formatMonthHeading(isoDate: string): string {
    const date = parseIsoDate(isoDate);
    const formatted = new Intl.DateTimeFormat('pt-BR', {
        month: 'long',
        year: 'numeric',
    }).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function findOverlappingAppointmentIds(
    appointments: readonly ApiAppointment[],
): Set<string> {
    const active = appointments.filter(
        (apt) =>
            apt.status !== 'cancelled' && apt.status !== 'no_show' && apt.status !== 'waitlist',
    );
    const ids = new Set<string>();
    for (let i = 0; i < active.length; i += 1) {
        const aStart = timeToMinutes(active[i].startTime);
        const aEnd = timeToMinutes(active[i].endTime);
        for (let j = i + 1; j < active.length; j += 1) {
            if (active[i].date !== active[j].date) continue;
            if (
                active[i].professionalId &&
                active[j].professionalId &&
                active[i].professionalId !== active[j].professionalId
            ) {
                continue;
            }
            const bStart = timeToMinutes(active[j].startTime);
            const bEnd = timeToMinutes(active[j].endTime);
            if (aStart < bEnd && aEnd > bStart) {
                ids.add(active[i].id);
                ids.add(active[j].id);
            }
        }
    }
    return ids;
}

const FAVORITES_STORAGE_PREFIX = 'vertice-schedule-favorite-professionals-v1:';

export function loadFavoriteProfessionalIds(userId: string): string[] {
    if (!userId) return [];
    try {
        const raw = window.localStorage.getItem(`${FAVORITES_STORAGE_PREFIX}${userId}`);
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed.filter((item): item is string => typeof item === 'string');
        }
        return [];
    } catch {
        return [];
    }
}

export function saveFavoriteProfessionalIds(userId: string, ids: string[]): void {
    if (!userId) return;
    try {
        window.localStorage.setItem(`${FAVORITES_STORAGE_PREFIX}${userId}`, JSON.stringify(ids));
    } catch {
        // Ignora falhas de quota ou modo privado
    }
}

const LAST_PROFESSIONAL_STORAGE_PREFIX = 'vertice-schedule-last-professional-v1:';

export function loadLastSelectedProfessionalId(userId: string): string | null {
    if (!userId) return null;
    try {
        const raw = window.localStorage.getItem(`${LAST_PROFESSIONAL_STORAGE_PREFIX}${userId}`);
        return raw && raw.trim().length > 0 ? raw : null;
    } catch {
        return null;
    }
}

export function saveLastSelectedProfessionalId(userId: string, professionalId: string): void {
    if (!userId || !professionalId) return;
    try {
        window.localStorage.setItem(
            `${LAST_PROFESSIONAL_STORAGE_PREFIX}${userId}`,
            professionalId,
        );
    } catch {
        // Ignora falhas de quota ou modo privado
    }
}
