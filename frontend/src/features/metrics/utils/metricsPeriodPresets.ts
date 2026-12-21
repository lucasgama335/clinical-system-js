import type { InactivePatientsPreset, MetricsPeriodPreset } from '../types';

export const METRICS_CLINIC_TIMEZONE = 'America/Sao_Paulo';

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: METRICS_CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PERIOD_RANGE_DAYS = 731;

export const PERIOD_PRESET_OPTIONS: readonly {
    id: MetricsPeriodPreset;
    label: string;
    shortLabel: string;
}[] = [
    { id: '7d', label: 'Últimos 7 dias', shortLabel: '7 dias' },
    { id: '30d', label: 'Últimos 30 dias', shortLabel: '30 dias' },
    { id: '90d', label: 'Últimos 90 dias', shortLabel: '90 dias' },
    { id: '6m', label: 'Últimos 6 meses', shortLabel: '6 meses' },
    { id: '1y', label: 'Últimos 12 meses', shortLabel: '1 ano' },
    { id: 'custom', label: 'Período personalizado', shortLabel: 'Personalizado' },
];

export const INACTIVE_PRESET_OPTIONS: readonly {
    id: InactivePatientsPreset;
    title: string;
    description: string;
}[] = [
    { id: '3m', title: '+3 meses', description: 'Sem atividade há 3 meses' },
    { id: '6m', title: '+6 meses', description: 'Sem atividade há 6 meses' },
    { id: '1y', title: '+1 ano', description: 'Sem atividade há 1 ano' },
    { id: 'custom', title: 'Personalizado', description: 'Dias ou data de corte' },
];

export function getClinicTodayIsoDate(now: Date = new Date()): string {
    const parts = clinicDateFormatter.formatToParts(now);
    const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
    const month = parts.find((part) => part.type === 'month')?.value ?? '01';
    const day = parts.find((part) => part.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
}

function toUtcDate(iso: string): Date {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, (month || 1) - 1, day || 1));
}

function toIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
    const date = toUtcDate(iso);
    date.setUTCDate(date.getUTCDate() + days);
    return toIsoDate(date);
}

export function addMonthsIso(iso: string, months: number): string {
    const [year, month, day] = iso.split('-').map(Number);
    const targetMonthIndex = (month || 1) - 1 + months;
    const targetYear = (year || 1970) + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDayOfTargetMonth = new Date(
        Date.UTC(targetYear, normalizedMonth + 1, 0),
    ).getUTCDate();
    const clampedDay = Math.min(day || 1, lastDayOfTargetMonth);
    return toIsoDate(new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)));
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
    const start = toUtcDate(startIso).getTime();
    const end = toUtcDate(endIso).getTime();
    return Math.floor((end - start) / 86_400_000) + 1;
}

export function validateCustomPeriodRange(
    startDate: string,
    endDate: string,
): string | null {
    if (!startDate || !endDate) {
        return 'Informe a data inicial e a data final do período.';
    }
    if (!ISO_DATE_REGEX.test(startDate) || !ISO_DATE_REGEX.test(endDate)) {
        return 'Use datas no formato YYYY-MM-DD.';
    }
    if (startDate > endDate) {
        return 'A data final deve ser igual ou posterior à data inicial.';
    }
    if (diffDaysInclusive(startDate, endDate) > MAX_PERIOD_RANGE_DAYS) {
        return 'O intervalo máximo permitido é de 24 meses (731 dias).';
    }
    return null;
}

export function resolvePeriodRange(
    preset: MetricsPeriodPreset,
    customStartDate: string,
    customEndDate: string,
    now: Date = new Date(),
): { startDate: string; endDate: string; error: string | null } {
    const today = getClinicTodayIsoDate(now);
    if (preset === 'custom') {
        const error = validateCustomPeriodRange(customStartDate, customEndDate);
        return {
            startDate: customStartDate,
            endDate: customEndDate,
            error,
        };
    }
    if (preset === '7d') {
        return { startDate: addDaysIso(today, -6), endDate: today, error: null };
    }
    if (preset === '90d') {
        return { startDate: addDaysIso(today, -89), endDate: today, error: null };
    }
    if (preset === '6m') {
        return { startDate: addMonthsIso(today, -6), endDate: today, error: null };
    }
    if (preset === '1y') {
        return { startDate: addMonthsIso(today, -12), endDate: today, error: null };
    }
    return { startDate: addDaysIso(today, -29), endDate: today, error: null };
}

export function resolvePreviousPeriodRange(startDate: string, endDate: string): {
    previousStartDate: string;
    previousEndDate: string;
} {
    const totalDays = Math.max(1, diffDaysInclusive(startDate, endDate));
    const previousEndDate = addDaysIso(startDate, -1);
    return {
        previousStartDate: addDaysIso(previousEndDate, -(totalDays - 1)),
        previousEndDate,
    };
}
