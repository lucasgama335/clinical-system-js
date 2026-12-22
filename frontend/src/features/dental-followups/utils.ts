import type { PlannedServiceDraft } from '@/features/financial/types';
import type { DentalFollowupServiceOption } from './types';

export function normalizeFollowUpSearchText(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function formatFollowUpDate(value: string | null | undefined): string | null {
    if (!value) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function stageRequiresDates(
    stage: 'pre_lab' | 'sent' | 'lab' | 'scheduled' | 'done',
): boolean {
    return stage !== 'pre_lab';
}

export function buildPlannedServiceDraft(option: DentalFollowupServiceOption): PlannedServiceDraft {
    return {
        rowKey: 'followup-service',
        serviceId: option.id,
        serviceName: option.name,
        category: option.category as PlannedServiceDraft['category'],
        quantity: 1,
        cashPriceCents: option.cashPriceCents,
        installmentPriceCents: option.installmentPriceCents,
        materialCostCents: option.defaultMaterialCostCents,
    };
}
