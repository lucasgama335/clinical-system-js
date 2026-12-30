export function formatDate(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '—';

    return parsed.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

export function formatDateTime(iso: string, options?: { withSeconds?: boolean }): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '—';

    return parsed.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        ...(options?.withSeconds ? { second: '2-digit' } : {}),
    });
}

export function toLocalDayBoundaryIso(
    dateValue: string,
    boundary: 'start' | 'end',
): string | undefined {
    if (!dateValue) return undefined;
    const suffix = boundary === 'start' ? 'T00:00:00.000' : 'T23:59:59.999';
    const parsed = new Date(`${dateValue}${suffix}`);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function getTodayIsoDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function getFirstDayOfCurrentMonthIso(): string {
    return `${getTodayIsoDate().slice(0, 7)}-01`;
}

/**
 * Soma (ou subtrai) dias a uma data civil YYYY-MM-DD usando UTC para evitar deslocamento de fuso.
 */
export function addDaysIso(baseIso: string, deltaDays: number): string {
    const [year, month, day] = baseIso.split('-').map(Number);
    const date = new Date(Date.UTC(year, (month || 1) - 1, (day || 1) + deltaDays));
    const yy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

/**
 * Formata datas civis no padrão YYYY-MM-DD para DD/MM/YYYY sem deslocamento de fuso horário.
 */
export function formatDateBr(isoDate: string): string {
    if (!isoDate) return '—';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
    if (!match) return isoDate;
    return `${match[3]}/${match[2]}/${match[1]}`;
}
