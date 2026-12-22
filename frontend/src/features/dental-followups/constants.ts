import {
    DECIDUOUS_QUADRANTS,
    PERMANENT_QUADRANTS,
    getToothAnatomicalName,
} from '@/features/patients/utils/odontogram';
import type { DentalFollowupStage } from './types';

export interface DentalStageMeta {
    stage: DentalFollowupStage;
    label: string;
    shortLabel: string;
    description: string;
    columnClass: string;
    badgeClass: string;
    dotClass: string;
}

export const DENTAL_FOLLOWUP_STAGES: readonly DentalStageMeta[] = [
    {
        stage: 'pre_lab',
        label: 'Pré-laboratório',
        shortLabel: 'Pré-laboratório',
        description: 'Serviços sendo preparados antes do envio ao laboratório.',
        columnClass: 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40',
        badgeClass:
            'bg-slate-100 text-slate-700 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
        dotClass: 'bg-slate-500',
    },
    {
        stage: 'sent',
        label: 'Envio',
        shortLabel: 'Envio',
        description: 'Serviços prontos/em transporte para o laboratório.',
        columnClass: 'border-sky-200 bg-sky-50/60 dark:border-sky-900/60 dark:bg-sky-950/25',
        badgeClass:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
        dotClass: 'bg-sky-500',
    },
    {
        stage: 'lab',
        label: 'Laboratório',
        shortLabel: 'Laboratório',
        description: 'Serviços que estão no laboratório responsável.',
        columnClass:
            'border-violet-200 bg-violet-50/60 dark:border-violet-900/60 dark:bg-violet-950/25',
        badgeClass:
            'bg-violet-50 text-violet-700 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-500/30',
        dotClass: 'bg-violet-500',
    },
    {
        stage: 'scheduled',
        label: 'Agenda',
        shortLabel: 'Agenda',
        description: 'Serviços aguardando ou com consulta agendada.',
        columnClass:
            'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/25',
        badgeClass:
            'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
        dotClass: 'bg-amber-500',
    },
    {
        stage: 'done',
        label: 'Realizado',
        shortLabel: 'Realizado',
        description: 'Serviços concluídos e prontos para registro financeiro.',
        columnClass:
            'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/25',
        badgeClass:
            'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30',
        dotClass: 'bg-emerald-500',
    },
];

export const DENTAL_STAGE_BY_ID: Record<DentalFollowupStage, DentalStageMeta> = Object.fromEntries(
    DENTAL_FOLLOWUP_STAGES.map((meta) => [meta.stage, meta]),
) as Record<DentalFollowupStage, DentalStageMeta>;

export const SUGGESTED_DENTAL_REGIONS = [
    'Arcada superior',
    'Arcada inferior',
    'Hemiarcada direita',
    'Hemiarcada esquerda',
    'Região anterior',
    'Região posterior',
    'Boca toda',
] as const;

export const DENTAL_TOOTH_GROUPS = [
    {
        dentition: 'permanent' as const,
        label: 'Dentição permanente',
        quadrants: [
            {
                key: 'upperRight',
                label: 'Superior direito',
                codes: [...PERMANENT_QUADRANTS.upperRight],
            },
            {
                key: 'upperLeft',
                label: 'Superior esquerdo',
                codes: [...PERMANENT_QUADRANTS.upperLeft],
            },
            {
                key: 'lowerRight',
                label: 'Inferior direito',
                codes: [...PERMANENT_QUADRANTS.lowerRight],
            },
            {
                key: 'lowerLeft',
                label: 'Inferior esquerdo',
                codes: [...PERMANENT_QUADRANTS.lowerLeft],
            },
        ],
    },
    {
        dentition: 'deciduous' as const,
        label: 'Dentição decídua',
        quadrants: [
            {
                key: 'upperRight',
                label: 'Superior direito',
                codes: [...DECIDUOUS_QUADRANTS.upperRight],
            },
            {
                key: 'upperLeft',
                label: 'Superior esquerdo',
                codes: [...DECIDUOUS_QUADRANTS.upperLeft],
            },
            {
                key: 'lowerRight',
                label: 'Inferior direito',
                codes: [...DECIDUOUS_QUADRANTS.lowerRight],
            },
            {
                key: 'lowerLeft',
                label: 'Inferior esquerdo',
                codes: [...DECIDUOUS_QUADRANTS.lowerLeft],
            },
        ],
    },
];

export function getToothLabel(code: string): string {
    return `${code} · ${getToothAnatomicalName(code)}`;
}

export function getLaboratoryWhatsAppUrl(whatsappPhone: string): string | null {
    const digits = whatsappPhone.replace(/\D/g, '');
    if (!digits) {
        return null;
    }
    const withCountryCode = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
    return `https://wa.me/${withCountryCode}`;
}
