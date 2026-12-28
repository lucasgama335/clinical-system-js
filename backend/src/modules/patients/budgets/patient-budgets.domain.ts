import { PERMISSIONS } from '@/common/constants/permissions';
import type {
    BudgetAccessSubject,
    BudgetCapabilities,
    BudgetContractSnapshotJson,
    BudgetDentalRegionJson,
    BudgetItemInput,
    DentalRegionCode,
    PatientBudgetItemRow,
    PatientBudgetRow,
    ResolvedBudgetItem,
} from './patient-budgets.types';
import { DENTAL_REGION_LABELS } from './patient-budgets.types';

const PERMANENT_FDI_CODES = new Set<string>();
for (const quadrant of ['1', '2', '3', '4']) {
    for (let position = 1; position <= 8; position += 1) {
        PERMANENT_FDI_CODES.add(`${quadrant}${position}`);
    }
}

const DECIDUOUS_FDI_CODES = new Set<string>();
for (const quadrant of ['5', '6', '7', '8']) {
    for (let position = 1; position <= 5; position += 1) {
        DECIDUOUS_FDI_CODES.add(`${quadrant}${position}`);
    }
}

export const VALID_DENTAL_TOOTH_CODES = new Set<string>([...PERMANENT_FDI_CODES, ...DECIDUOUS_FDI_CODES]);
export const DENTAL_REGION_CODES: readonly DentalRegionCode[] = ['maxilla', 'mandible', 'face', 'upper_arch', 'lower_arch', 'arches'];
export const VALID_DENTAL_REGION_CODES = new Set<string>(DENTAL_REGION_CODES);

export const REQUIRED_CONTRACT_VARIABLES = ['paciente', 'paciente-cpf', 'paciente-rg', 'paciente-endereco', 'profissional', 'orcamento-total'] as const;

export function isDentalServiceType(serviceType: string | null | undefined): boolean {
    return serviceType === 'odontologia';
}

export function isValidDentalRegionCode(kind: 'tooth' | 'region', code: string): boolean {
    return kind === 'tooth' ? VALID_DENTAL_TOOTH_CODES.has(code) : VALID_DENTAL_REGION_CODES.has(code);
}

export function getDentalRegionLabel(region: Pick<BudgetDentalRegionJson, 'kind' | 'code'>): string {
    if (region.kind === 'tooth') return `Dente ${region.code}`;
    return DENTAL_REGION_LABELS[region.code as DentalRegionCode] ?? region.code;
}

export function formatDentalRegionsLabel(regions: readonly BudgetDentalRegionJson[]): string {
    if (regions.length === 0) return '—';
    return regions.map((region) => getDentalRegionLabel(region)).join(', ');
}

export function resolveBudgetCapabilities(
    subject: BudgetAccessSubject,
    actorId: string,
    permissions: readonly string[],
): BudgetCapabilities {
    const isMaster = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.BUDGETS_MANAGE_ALL);
    if (isMaster) {
        return { canView: true, canManage: true };
    }

    const isCreator = subject.createdById === actorId;
    const isResponsible = subject.responsibleProfessionalId === actorId;
    const isRealizante = subject.realizanteProfessionalIds.includes(actorId);
    const canManagePermission = permissions.includes(PERMISSIONS.BUDGETS_MANAGE);
    const canShowPermission = permissions.includes(PERMISSIONS.BUDGETS_SHOW);
    const canManage = canManagePermission && (isCreator || isResponsible);
    const canView = canManage || (canShowPermission && (isCreator || isResponsible || isRealizante));

    return { canView, canManage };
}

export function resolveBudgetAccessSubject(
    budget: PatientBudgetRow,
    items: readonly Pick<PatientBudgetItemRow, 'professionalId'>[],
): BudgetAccessSubject {
    const realizanteIds = new Set<string>();
    for (const item of items) {
        if (item.professionalId) {
            realizanteIds.add(item.professionalId);
        }
    }
    return {
        createdById: budget.createdById,
        responsibleProfessionalId: budget.responsibleProfessionalId,
        realizanteProfessionalIds: [...realizanteIds],
    };
}

export function calculateBudgetTotals(subtotalCents: number, discountCents: number): { subtotalCents: number; discountCents: number; totalCents: number } {
    return {
        subtotalCents,
        discountCents,
        totalCents: subtotalCents - discountCents,
    };
}

export interface NormalizedBudgetItemInput extends BudgetItemInput {
    regions: BudgetDentalRegionJson[];
}

export function normalizeBudgetItemRegions(item: BudgetItemInput, dental: boolean): { regions: BudgetDentalRegionJson[]; totalPriceCents: number } {
    if (!dental) {
        return {
            regions: [],
            totalPriceCents: item.totalPriceCents ?? 0,
        };
    }

    const rawRegions = item.regions ?? [];
    const seen = new Set<string>();
    const regions: BudgetDentalRegionJson[] = [];
    for (const region of rawRegions) {
        const key = `${region.kind}:${region.code}`;
        if (seen.has(key)) {
            throw new Error(`A região ${getDentalRegionLabel(region)} foi informada mais de uma vez no mesmo serviço.`);
        }
        seen.add(key);
        regions.push({
            kind: region.kind,
            code: region.code,
            priceCents: region.priceCents ?? null,
        });
    }

    if (item.singleValueForRegions !== false) {
        return {
            regions: regions.map((region) => ({ ...region, priceCents: null })),
            totalPriceCents: item.totalPriceCents ?? 0,
        };
    }

    return {
        regions,
        totalPriceCents: regions.reduce((sum, region) => sum + (region.priceCents ?? 0), 0),
    };
}

export function toResolvedBudgetItem(item: ResolvedBudgetItem): ResolvedBudgetItem {
    return item;
}

export function calculateAgeFromIsoDate(isoDate: string, reference: Date = new Date()): number | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
    const [year, month, day] = isoDate.split('-').map(Number);
    if (!year || !month || !day) return null;
    const referenceParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(reference);
    const [refYear, refMonth, refDay] = referenceParts.split('-').map(Number);
    let age = refYear - year;
    if (refMonth < month || (refMonth === month && refDay < day)) {
        age -= 1;
    }
    return age >= 0 && age <= 130 ? age : null;
}

export function formatDateBr(value: string | null | undefined): string {
    if (!value) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return value;
    return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatBrl(cents: number): string {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatCpf(value: string): string {
    const digits = value.replace(/\D/g, '');
    if (digits.length !== 11) return value;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function buildBudgetSnapshotBlock(
    budget: PatientBudgetRow,
    items: readonly PatientBudgetItemRow[],
    generatedAt: Date,
): BudgetContractSnapshotJson['budget'] {
    return {
        number: budget.number,
        description: budget.description,
        issueDate: budget.issueDate,
        dueDate: budget.dueDate,
        subtotalCents: budget.subtotalCents,
        discountCents: budget.discountCents,
        totalCents: budget.totalCents,
        treatments: items.map((item) => ({
            serviceName: item.serviceName,
            professionalName: item.professionalName,
            regionsLabel: formatDentalRegionsLabel(item.regions),
            totalPriceCents: item.totalPriceCents,
        })),
        generatedAt: generatedAt.toISOString(),
    };
}

export function buildContractVariables(snapshot: BudgetContractSnapshotJson): Record<string, string> {
    const { patient, guardian, professional, clinic, budget } = snapshot;
    const treatments = budget.treatments
        .map((treatment) => {
            const regions = treatment.regionsLabel && treatment.regionsLabel !== '—' ? ` (${treatment.regionsLabel})` : '';
            return `${treatment.serviceName}${regions}`;
        })
        .join('; ');
    const paymentCondition = budget.dueDate
        ? `Pagamento com vencimento em ${formatDateBr(budget.dueDate)}, conforme condições acordadas na aprovação do orçamento`
        : 'Pagamento à vista, conforme condições acordadas na aprovação do orçamento';
    const contractDate = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(new Date(budget.generatedAt));
    const ageLabel = patient.age !== null && patient.age !== undefined ? `${patient.age} ${patient.age === 1 ? 'ano' : 'anos'}` : '';
    const variableEntries: Record<string, string> = {
        paciente: patient.name,
        'paciente-nome': patient.name,
        'paciente-cpf': formatCpf(patient.cpf),
        'paciente-rg': patient.rg,
        'paciente-nascimento': formatDateBr(patient.birthDate),
        'paciente-idade': ageLabel,
        'paciente-email': patient.email,
        'paciente-telefone': patient.phone,
        'paciente-endereco': patient.address,
        responsavel: guardian.name,
        'responsavel-nome': guardian.name,
        'responsavel-cpf': formatCpf(guardian.cpf),
        'responsavel-telefone': guardian.phone,
        profissional: professional.name,
        'profissional-nome': professional.name,
        'profissional-cpf': formatCpf(professional.cpf),
        'profissional-registro': professional.councilRegistration,
        clinica: clinic.name,
        'clinica-nome': clinic.name,
        'clinica-cnpj': clinic.cnpj,
        'clinica-telefone': clinic.phone,
        'clinica-endereco': clinic.address,
        orcamento: String(budget.number),
        'orcamento-numero': String(budget.number),
        'orcamento-descricao': budget.description,
        'orcamento-data': formatDateBr(budget.issueDate),
        'orcamento-vencimento': formatDateBr(budget.dueDate),
        'orcamento-subtotal': formatBrl(budget.subtotalCents),
        'orcamento-desconto': formatBrl(budget.discountCents),
        'orcamento-total': formatBrl(budget.totalCents),
        'orcamento-tratamentos': treatments,
        'orcamento-condicao-pagamento': paymentCondition,
        'data-contrato': contractDate,
        'data-geracao': new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(budget.generatedAt)),
        'local-data': `${clinic.address.split('-')[0]?.trim() || 'Local'}, ${formatDateBr(budget.generatedAt.slice(0, 10))}`,
    };
    return variableEntries;
}

export function applyContractVariables(text: string, variables: Record<string, string>): string {
    return text.replace(/%([a-zA-Z0-9_-]+)%/g, (full, key: string) => {
        if (Object.prototype.hasOwnProperty.call(variables, key)) {
            return variables[key] ?? '';
        }
        return full;
    });
}

export function collectRichTextPlainText(content: { content?: unknown[] } | null | undefined): string {
    if (!content) return '';
    const parts: string[] = [];
    const visit = (nodes: unknown[] | undefined) => {
        if (!Array.isArray(nodes)) return;
        for (const raw of nodes) {
            if (!raw || typeof raw !== 'object') continue;
            const node = raw as { type?: string; text?: string; content?: unknown[] };
            if (typeof node.text === 'string') parts.push(node.text);
            if (Array.isArray(node.content)) visit(node.content);
            if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') parts.push('\n');
        }
    };
    visit(content.content);
    return parts.join('').trim();
}

export function currentDateInSaoPaulo(reference: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(reference);
}

export function addDaysIsoDate(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}
