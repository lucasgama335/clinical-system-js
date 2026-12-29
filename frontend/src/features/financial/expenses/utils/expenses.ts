import { formatDateBr, getTodayIsoDate } from '@/shared/utils/date';
import { normalizeDigits } from '@/shared/utils/masks';
import { isValidCpf } from '@/shared/utils/masks';
import type {
    FinancialExpenseOrigin,
    FinancialExpenseStatus,
    FinancialPartnerKind,
    FinancialPersonType,
} from '../types';

export const PARTNER_KIND_LABELS: Record<FinancialPartnerKind, string> = {
    client: 'Cliente',
    supplier: 'Fornecedor',
    both: 'Cliente e Fornecedor',
};

export const PERSON_TYPE_LABELS: Record<FinancialPersonType, string> = {
    individual: 'Pessoa Física',
    company: 'Pessoa Jurídica',
};

export const EXPENSE_STATUS_LABELS: Record<FinancialExpenseStatus, string> = {
    pending: 'Pendente',
    partial: 'Parcial',
    paid: 'Pago',
    cancelled: 'Cancelado',
};

export const EXPENSE_ORIGIN_LABELS: Record<FinancialExpenseOrigin, string> = {
    one_off: 'Avulsa',
    recurring: 'Recorrente',
};

export const EXPENSE_STATUS_BADGE_CLASSES: Record<FinancialExpenseStatus, string> = {
    pending:
        'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    partial:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
    paid: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    cancelled:
        'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export function isValidCnpj(value: string): boolean {
    const digits = normalizeDigits(value);
    if (digits.length !== 14) return false;
    if (/^(\d)\1{13}$/.test(digits)) return false;

    const calcDigit = (length: number): number => {
        let weight = length - 7;
        let sum = 0;
        for (let index = 0; index < length; index += 1) {
            sum += Number(digits[index]) * weight;
            weight -= 1;
            if (weight === 1) weight = 9;
        }
        const remainder = sum % 11;
        return remainder < 2 ? 0 : 11 - remainder;
    };

    return calcDigit(12) === Number(digits[12]) && calcDigit(13) === Number(digits[13]);
}

export function isValidDocumentForPersonType(
    document: string,
    personType: FinancialPersonType,
): boolean {
    const digits = normalizeDigits(document);
    if (!digits) return true;
    return personType === 'individual' ? isValidCpf(digits) : isValidCnpj(digits);
}

export function formatDocument(document: string | null): string {
    if (!document) return '—';
    const digits = normalizeDigits(document);
    if (digits.length === 11) {
        return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    }
    if (digits.length === 14) {
        return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
    }
    return document;
}

export function formatPhone(phone: string | null): string {
    if (!phone) return '—';
    const digits = normalizeDigits(phone);
    if (digits.length === 11) {
        return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
        return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return phone;
}

export function getCurrentMonthRange(): { start: string; end: string } {
    const today = getTodayIsoDate();
    const [year, month] = today.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthPart = String(month).padStart(2, '0');
    return {
        start: `${year}-${monthPart}-01`,
        end: `${year}-${monthPart}-${String(lastDay).padStart(2, '0')}`,
    };
}

export function getCurrentCompetenceMonth(): string {
    return getTodayIsoDate().slice(0, 7);
}

export function dateInputToIso(dateValue: string): string {
    if (!dateValue) return new Date().toISOString();
    const parsed = new Date(`${dateValue}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export function isoToDateInput(value: string | null | undefined): string {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function formatDueDate(dueDate: string, isOverdue: boolean): string {
    return isOverdue ? `${formatDateBr(dueDate)} (atrasada)` : formatDateBr(dueDate);
}

export function formatCompetenceMonthLabel(competenceMonth: string): string {
    const [year, month] = competenceMonth.split('-').map(Number);
    if (!year || !month) return competenceMonth;
    const label = new Intl.DateTimeFormat('pt-BR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
    return label.charAt(0).toUpperCase() + label.slice(1);
}

export function buildDueDatePreview(yearMonth: string, dayOfMonth: number): string {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth)) return '';
    const [year, month] = yearMonth.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const day = String(Math.min(Math.max(1, dayOfMonth), lastDay)).padStart(2, '0');
    return `${yearMonth}-${day}`;
}

export function formatPeriodLabel(periodStart: string | null, periodEnd: string | null): string {
    if (!periodStart && !periodEnd) return 'Todo o período';
    if (periodStart && periodEnd) {
        return `${formatDateBr(periodStart)} a ${formatDateBr(periodEnd)}`;
    }
    return periodStart
        ? `A partir de ${formatDateBr(periodStart)}`
        : `Até ${formatDateBr(periodEnd!)}`;
}
