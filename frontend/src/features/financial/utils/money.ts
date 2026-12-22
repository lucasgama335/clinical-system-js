import type {
    ClinicalServiceCategory,
    ClinicalServiceType,
    CommissionBase,
    FinancialOrderStatus,
    FinancialPricingMode,
} from '../types';

export const CLINICAL_SERVICE_CATEGORY_LABELS: Record<ClinicalServiceCategory, string> = {
    consultation: 'Consulta',
    exam: 'Exame',
    procedure: 'Procedimento',
    session: 'Sessão',
};

export const CLINICAL_SERVICE_CATEGORY_BADGE_CLASSES: Record<ClinicalServiceCategory, string> = {
    consultation:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
    exam: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-200',
    procedure:
        'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    session:
        'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/50 dark:text-teal-200',
};

export const CLINICAL_SERVICE_TYPE_LABELS: Record<ClinicalServiceType, string> = {
    medicina: 'Medicina',
    enfermagem: 'Enfermagem',
    psicologia: 'Psicologia',
    nutricao: 'Nutrição',
    fisioterapia: 'Fisioterapia',
    farmacia: 'Farmácia',
    fonoaudiologia: 'Fonoaudiologia',
    biomedicina: 'Biomedicina',
    educacao_fisica: 'Educação física',
    servico_social: 'Serviço social',
    biologia: 'Biologia',
    medicina_veterinaria: 'Medicina veterinária',
    radiologia: 'Radiologia',
    quimica: 'Química',
    odontologia: 'Odontologia',
    outro: 'Outro',
};

export const PRICING_MODE_LABELS: Record<FinancialPricingMode, string> = {
    cash: 'Tabela à vista',
    installment: 'Tabela a prazo',
};

export const COMMISSION_BASE_LABELS: Record<CommissionBase, string> = {
    net: 'Valor líquido (após taxa e material)',
    gross: 'Valor bruto (após material; clínica absorve taxa)',
};

export const COMMISSION_BASE_SHORT_LABELS: Record<CommissionBase, string> = {
    net: 'Líquido',
    gross: 'Bruto',
};

export const FINANCIAL_ORDER_STATUS_LABELS: Record<FinancialOrderStatus, string> = {
    pending: 'Pendente',
    partial: 'Pagamento parcial',
    paid: 'Pago',
    cancelled: 'Cancelado',
};

export const FINANCIAL_ORDER_STATUS_BADGE_CLASSES: Record<FinancialOrderStatus, string> = {
    pending:
        'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    partial:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
    paid: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    cancelled:
        'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

const BRL_FORMATTER = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
});

const BRL_NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

export function formatCentsToBRL(cents: number): string {
    return BRL_FORMATTER.format(cents / 100);
}

export function centsToInput(cents: number): string {
    return (cents / 100).toFixed(2).replace('.', ',');
}

export function centsToBrlInput(cents: number): string {
    return `R$ ${BRL_NUMBER_FORMATTER.format(cents / 100)}`;
}

export function formatBrlCurrencyMask(raw: string, previousValue?: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits === '') return '';

    if (previousValue === 'R$ 0,00' && raw.length < previousValue.length && /^0+$/.test(digits)) {
        return '';
    }

    const normalizedDigits = digits.replace(/^0+/, '') || '0';
    const parsedCents = Number(normalizedDigits);
    if (!Number.isSafeInteger(parsedCents) || parsedCents > 100_000_000) {
        return previousValue !== undefined && previousValue !== ''
            ? previousValue
            : centsToBrlInput(100_000_000);
    }

    return centsToBrlInput(parsedCents);
}

export function parseInputToCents(raw: string): number | null {
    const cleaned = raw.replace(/R\$/gi, '').trim().replace(/\s+/g, '');
    if (cleaned === '') return null;

    let normalized = cleaned;
    if (cleaned.includes(',')) {
        normalized = cleaned.replace(/\./g, '').replace(',', '.');
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return Math.round(parsed * 100);
}

export function formatBpsToPercent(bps: number): string {
    return `${(bps / 100).toFixed(2).replace('.', ',')}%`;
}

export function bpsToInput(bps: number): string {
    return (bps / 100).toFixed(2).replace('.', ',');
}

export function bpsToPercentInput(bps: number): string {
    return `${(bps / 100).toFixed(2).replace('.', ',')}%`;
}

export function formatPercentageMask(raw: string, previousValue?: string): string {
    let digits = raw.replace(/\D/g, '');
    if (digits === '') return '';

    if (previousValue === '0,00%' && raw.length < previousValue.length && /^0+$/.test(digits)) {
        return '';
    }

    if (previousValue && previousValue.endsWith('%') && raw === previousValue.slice(0, -1)) {
        digits = digits.slice(0, -1);
        if (digits === '') return '';
    }

    const normalizedDigits = digits.replace(/^0+/, '') || '0';
    const parsedBps = Number(normalizedDigits);
    if (!Number.isSafeInteger(parsedBps) || parsedBps > 10000) {
        return previousValue !== undefined && previousValue !== ''
            ? previousValue
            : bpsToPercentInput(10000);
    }

    return bpsToPercentInput(parsedBps);
}

export function parseInputToBps(raw: string): number | null {
    const cleaned = raw.trim().replace(/%/g, '').replace(/\s+/g, '');
    if (cleaned === '') return null;
    const normalized = cleaned.replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
    return Math.round(parsed * 100);
}
