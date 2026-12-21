import type { WhatsappBusinessHours, WhatsappBusinessHoursWindow } from '@/database/schemas/whatsapp.schema';

const WEEKDAY_TO_INDEX: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
};

export interface ZonedDateTimeParts {
    weekday: number; // 0 = domingo
    dateIso: string; // YYYY-MM-DD no fuso
    minutesOfDay: number; // 0..1439
}

function parseTimeToMinutes(value: string): number | null {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
    if (!match) {
        return null;
    }
    return Number(match[1]) * 60 + Number(match[2]);
}

export function getZonedParts(date: Date, timeZone: string): ZonedDateTimeParts {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    return {
        weekday: WEEKDAY_TO_INDEX[get('weekday')] ?? 0,
        dateIso: `${year}-${month}-${day}`,
        minutesOfDay: Number(get('hour')) * 60 + Number(get('minute')),
    };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Converte uma data/hora local no fuso informado para o instante UTC correspondente. */
export function zonedDateTimeToUtc(dateIso: string, minutesOfDay: number, timeZone: string): Date {
    const [year, month, day] = dateIso.split('-').map(Number);
    const hour = Math.floor(minutesOfDay / 60);
    const minute = minutesOfDay % 60;
    const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const offset = getTimeZoneOffsetMs(new Date(guess), timeZone);
    return new Date(guess - offset);
}

function addDaysToIsoDate(dateIso: string, days: number): string {
    const [year, month, day] = dateIso.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return date.toISOString().slice(0, 10);
}

function getDayWindows(config: WhatsappBusinessHours, date: Date): WhatsappBusinessHoursWindow[] {
    const parts = getZonedParts(date, config.timezone);
    if (config.holidays.includes(parts.dateIso)) {
        return [];
    }
    return [...(config.weekly[String(parts.weekday)] ?? [])].sort((a, b) => a.start.localeCompare(b.start));
}

/** O instante está dentro de alguma janela de envio permitida? */
export function isWithinBusinessHours(config: WhatsappBusinessHours, now: Date): boolean {
    const parts = getZonedParts(now, config.timezone);
    if (config.holidays.includes(parts.dateIso)) {
        return false;
    }
    const windows = config.weekly[String(parts.weekday)] ?? [];
    return windows.some((window) => {
        const start = parseTimeToMinutes(window.start);
        const end = parseTimeToMinutes(window.end);
        if (start === null || end === null) {
            return false;
        }
        return parts.minutesOfDay >= start && parts.minutesOfDay < end;
    });
}

/** Próximo início de janela de envio a partir de `now` (inclusive se já estiver dentro de uma janela). */
export function findNextWindowStart(config: WhatsappBusinessHours, now: Date): Date | null {
    if (isWithinBusinessHours(config, now)) {
        return now;
    }
    const parts = getZonedParts(now, config.timezone);
    for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
        const dateIso = addDaysToIsoDate(parts.dateIso, dayOffset);
        const dayParts = getZonedParts(zonedDateTimeToUtc(dateIso, 12 * 60, config.timezone), config.timezone);
        if (config.holidays.includes(dateIso)) {
            continue;
        }
        const windows = config.weekly[String(dayParts.weekday)] ?? [];
        for (const window of windows) {
            const start = parseTimeToMinutes(window.start);
            if (start === null) {
                continue;
            }
            const candidate = zonedDateTimeToUtc(dateIso, start, config.timezone);
            if (candidate.getTime() > now.getTime()) {
                return candidate;
            }
        }
    }
    return null;
}

/**
 * Ajusta um instante desejado para dentro da janela de envio, antecipando para o fim da última janela
 * permitida antes dele. Retorna `null` se não existir janela permitida antes do instante desejado.
 */
export function adjustToBusinessHoursBefore(config: WhatsappBusinessHours, desired: Date): Date | null {
    if (isWithinBusinessHours(config, desired)) {
        return desired;
    }
    const parts = getZonedParts(desired, config.timezone);
    for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
        const dateIso = addDaysToIsoDate(parts.dateIso, -dayOffset);
        if (config.holidays.includes(dateIso)) {
            continue;
        }
        const dayParts = getZonedParts(zonedDateTimeToUtc(dateIso, 12 * 60, config.timezone), config.timezone);
        const windows = [...(config.weekly[String(dayParts.weekday)] ?? [])].sort((a, b) => b.end.localeCompare(a.end));
        for (const window of windows) {
            const end = parseTimeToMinutes(window.end);
            const start = parseTimeToMinutes(window.start);
            if (end === null || start === null) {
                continue;
            }
            const candidate = zonedDateTimeToUtc(dateIso, end, config.timezone);
            if (candidate.getTime() <= desired.getTime() && start < end) {
                // Se o desejado é no mesmo dia e antes do início da janela, não serve; continua para o dia anterior
                if (dayOffset === 0 && parts.minutesOfDay < start) {
                    continue;
                }
                return candidate;
            }
        }
    }
    return null;
}

export function getBusinessHoursDayWindows(config: WhatsappBusinessHours, date: Date): WhatsappBusinessHoursWindow[] {
    return getDayWindows(config, date);
}
