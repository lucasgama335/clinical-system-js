import { formatPhoneMask, normalizeDigits } from '@/shared/utils/masks';

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR');

const PERCENT_FORMATTER = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
});

const COMPACT_CURRENCY_FORMATTER = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
});

export function formatCentsToBrl(cents: number): string {
    return BRL_FORMATTER.format(cents / 100);
}

export function formatCompactCentsToBrl(cents: number): string {
    const reais = cents / 100;
    const absolute = Math.abs(reais);
    if (absolute >= 1_000_000) {
        return `R$ ${COMPACT_CURRENCY_FORMATTER.format(reais / 1_000_000)} mi`;
    }
    if (absolute >= 1_000) {
        return `R$ ${COMPACT_CURRENCY_FORMATTER.format(reais / 1_000)} mil`;
    }
    return `R$ ${COMPACT_CURRENCY_FORMATTER.format(reais)}`;
}

export function formatInteger(value: number): string {
    return NUMBER_FORMATTER.format(value);
}

export function formatPercent(value: number): string {
    return `${PERCENT_FORMATTER.format(value)}%`;
}

export function formatDeltaPct(deltaPct: number | null): string {
    if (deltaPct === null) return '—';
    const sign = deltaPct > 0 ? '+' : '';
    return `${sign}${PERCENT_FORMATTER.format(deltaPct)}%`;
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
    const rounded = Math.max(0, Math.round(seconds));
    if (rounded < 60) return `${rounded}s`;
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const secs = rounded % 60;
    if (hours > 0) return `${hours}h ${minutes}min`;
    return secs > 0 ? `${minutes}min ${secs}s` : `${minutes}min`;
}

export function formatDaysInactive(days: number): string {
    if (days <= 0) return 'Hoje';
    return `${NUMBER_FORMATTER.format(days)} ${days === 1 ? 'dia' : 'dias'}`;
}

const ACTIVITY_TYPE_LABEL_MAP: Record<string, string> = {
    appointment: 'Atendimento',
    clinical_evolution: 'Evolução clínica',
    document: 'Documento',
    odontogram: 'Odontograma',
    anthropometry: 'Antropometria',
    financial_order: 'Comanda financeira',
};

export function formatActivityTypeLabel(activityType: string | null): string {
    if (!activityType) return 'Sem atividade registrada';
    return ACTIVITY_TYPE_LABEL_MAP[activityType] ?? activityType;
}

export function formatCoverageTypeLabel(coverageType: 'particular' | 'convenio'): string {
    return coverageType === 'convenio' ? 'Convênio' : 'Particular';
}

export function formatPhoneDisplay(phone: string): string {
    const masked = formatPhoneMask(phone);
    return masked || phone;
}

export function buildWhatsAppUrl(phone: string, patientName?: string): string | null {
    const digits = normalizeDigits(phone);
    if (digits.length < 10) return null;
    const withCountryCode =
        digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
    const firstName = patientName?.trim().split(/\s+/)[0] ?? '';
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!';
    const message = `${greeting} Sentimos sua falta na clínica. Podemos ajudar a agendar seu retorno?`;
    return `https://wa.me/${withCountryCode}?text=${encodeURIComponent(message)}`;
}
