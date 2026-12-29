import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type { ApiPatient } from '../types/patient';
import type { ApiPatientBudgetDetail } from '../types/budgets';
import { formatCentsToBRL } from '@/features/financial/utils/money';
import { calculateAge, formatPatientAddress, getPatientDisplayName } from './clinical';
import { BUDGET_STATUS_LABELS, formatBudgetDate, formatBudgetRegions } from './budgets';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

export interface BudgetPrintOptions {
    showTotal: boolean;
    showItemValues: boolean;
    showDescription: boolean;
}

export const DEFAULT_BUDGET_PRINT_OPTIONS: BudgetPrintOptions = {
    showTotal: true,
    showItemValues: true,
    showDescription: true,
};

let activePrintIframe: HTMLIFrameElement | null = null;
let activeCleanupTimer: number | null = null;

function cleanupPrintIframe() {
    if (activeCleanupTimer !== null) {
        window.clearTimeout(activeCleanupTimer);
        activeCleanupTimer = null;
    }
    if (activePrintIframe) {
        activePrintIframe.remove();
        activePrintIframe = null;
    }
}

export function buildBudgetPrintHtml(
    patient: ApiPatient,
    budget: ApiPatientBudgetDetail,
    options: BudgetPrintOptions = DEFAULT_BUDGET_PRINT_OPTIONS,
): string {
    const printOptions = { ...DEFAULT_BUDGET_PRINT_OPTIONS, ...options };
    const logoUrl = getBrandPrintLogoUrl();
    const brandLogoHtml = logoUrl
        ? `<img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(CLINIC_NAME)}" />`
        : '';
    const age = calculateAge(patient.birthDate);
    const itemsHtml = budget.items
        .map((item, index) => {
            const isDental = item.serviceType === 'odontologia';
            const regions = isDental
                ? `<div class="item-sub">Dentes/regiões: ${escapeHtml(formatBudgetRegions(item.regions))}</div>`
                : '';
            const valueCell = printOptions.showItemValues
                ? `<td class="money">${escapeHtml(formatCentsToBRL(item.totalPriceCents))}</td>`
                : '';
            return `<tr>
                <td class="num">${index + 1}</td>
                <td>
                    <div class="item-name">${escapeHtml(item.serviceName)}</div>
                    <div class="item-sub">Profissional: ${escapeHtml(item.professionalName)}</div>
                    ${regions}
                </td>
                ${valueCell}
            </tr>`;
        })
        .join('');
    const descriptionField = printOptions.showDescription
        ? `<div><div class="label">Descrição</div><div>${escapeHtml(budget.description)}</div></div>`
        : '';
    const itemValueHeader = printOptions.showItemValues
        ? '<th style="text-align: right;">Valor</th>'
        : '';
    const totalsBlock = printOptions.showTotal
        ? `<div class="totals">
        <div class="totals-row"><span>Subtotal</span><span>${escapeHtml(formatCentsToBRL(budget.subtotalCents))}</span></div>
        <div class="totals-row"><span>Desconto</span><span>-${escapeHtml(formatCentsToBRL(budget.discountCents))}</span></div>
        <div class="totals-row total"><span>Total</span><span>${escapeHtml(formatCentsToBRL(budget.totalCents))}</span></div>
    </div>`
        : '';
    const rejectionBlock = budget.status === 'rejected' && budget.rejectionReason
        ? `<div class="highlight"><strong>Motivo da reprovação:</strong> ${escapeHtml(budget.rejectionReason)}</div>`
        : '';
    const notesBlock = budget.notes
        ? `<div class="notes"><strong>Observações:</strong><br />${escapeHtml(budget.notes).replace(/\n/g, '<br />')}</div>`
        : '';

    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Orçamento #${budget.number} - ${escapeHtml(getPatientDisplayName(patient))}</title>
<style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 18px; }
    .brand-logo { display: block; height: 48px; width: auto; max-width: 220px; object-fit: contain; margin: 0 0 6px 0; }
    .clinic-name { font-size: 18px; font-weight: 700; margin: 0; }
    .muted { color: #475569; font-size: 10px; }
    .title { font-size: 16px; font-weight: 700; margin: 0 0 4px; }
    .status { display: inline-block; border: 1px solid #334155; border-radius: 999px; padding: 2px 10px; font-size: 10px; font-weight: 700; }
    .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
    .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; color: #334155; border-bottom: 1.5px solid #0f172a; padding: 6px 4px; }
    td { border-bottom: 1px solid #e2e8f0; padding: 7px 4px; vertical-align: top; }
    td.num { width: 28px; color: #64748b; font-weight: 700; }
    td.money { width: 120px; text-align: right; font-weight: 600; white-space: nowrap; }
    .item-name { font-weight: 600; }
    .item-sub { color: #475569; font-size: 10.5px; margin-top: 1px; }
    .totals { margin-top: 12px; margin-left: auto; width: 280px; }
    .totals-row { display: flex; justify-content: space-between; padding: 3px 0; }
    .totals-row.total { border-top: 1.5px solid #0f172a; margin-top: 4px; padding-top: 6px; font-size: 14px; font-weight: 700; }
    .notes, .highlight { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #cbd5e1; font-size: 11px; }
    .footer { margin-top: 26px; padding-top: 8px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; color: #64748b; font-size: 9px; }
    .signature { margin-top: 42px; display: grid; grid-template-columns: 1fr 1fr; gap: 36px; page-break-inside: avoid; }
    .signature-line { border-top: 1px solid #475569; padding-top: 4px; text-align: center; font-size: 10px; color: #334155; }
</style>
</head>
<body>
    <header class="header">
        <div>
            ${brandLogoHtml}
            <p class="clinic-name">${escapeHtml(CLINIC_NAME)}</p>
            <div class="muted">${escapeHtml(CLINIC_ADDRESS)}</div>
        </div>
        <div style="text-align: right;">
            <div class="title">Orçamento nº ${budget.number}</div>
            <div class="muted">Emitido em ${escapeHtml(formatBudgetDate(budget.issueDate))}${budget.dueDate ? ` · Vencimento ${escapeHtml(formatBudgetDate(budget.dueDate))}` : ''}</div>
            <div style="margin-top: 6px;"><span class="status">${escapeHtml(BUDGET_STATUS_LABELS[budget.status])}</span></div>
        </div>
    </header>

    <section class="box">
        <div class="grid">
            <div><div class="label">Paciente</div><div>${escapeHtml(getPatientDisplayName(patient))}</div></div>
            <div><div class="label">CPF / Nascimento</div><div>${escapeHtml(formatCpfDisplay(patient.cpf))}${patient.rg ? ` · RG ${escapeHtml(patient.rg)}` : ''} · ${escapeHtml(formatBudgetDate(patient.birthDate))}${age !== null ? ` (${age} anos)` : ''}</div></div>
            <div><div class="label">Contato</div><div>${escapeHtml(formatPhoneMask(patient.phone))}${patient.email ? ` · ${escapeHtml(patient.email)}` : ''}</div></div>
            <div><div class="label">Endereço</div><div>${escapeHtml(formatPatientAddress(patient) || 'Não informado')}</div></div>
            <div><div class="label">Profissional responsável</div><div>${escapeHtml(budget.responsibleProfessional.name)}</div></div>
            ${descriptionField}
        </div>
    </section>

    <table>
        <thead>
            <tr><th>#</th><th>Serviço</th>${itemValueHeader}</tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
    </table>

    ${totalsBlock}

    ${rejectionBlock}
    ${notesBlock}

    <div class="signature">
        <div class="signature-line">${escapeHtml(budget.responsibleProfessional.name)}<br />Profissional responsável</div>
        <div class="signature-line">${escapeHtml(getPatientDisplayName(patient))}<br />Paciente / responsável</div>
    </div>

    <footer class="footer">
        <span>Orçamento emitido eletronicamente pelo sistema da clínica.</span>
        <span>Orçamento nº ${budget.number}</span>
    </footer>
</body>
</html>`;
}

export function printPatientBudget(
    patient: ApiPatient,
    budget: ApiPatientBudgetDetail,
    options: BudgetPrintOptions = DEFAULT_BUDGET_PRINT_OPTIONS,
): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildBudgetPrintHtml(patient, budget, options);
        const iframe = window.document.createElement('iframe');
        iframe.setAttribute('aria-hidden', 'true');
        iframe.tabIndex = -1;
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.style.visibility = 'hidden';
        activePrintIframe = iframe;
        iframe.onload = () => {
            const printWindow = iframe.contentWindow;
            if (!printWindow) {
                cleanupPrintIframe();
                reject(new Error('Não foi possível abrir o diálogo de impressão do navegador.'));
                return;
            }
            const handleAfterPrint = () => {
                printWindow.removeEventListener('afterprint', handleAfterPrint);
                cleanupPrintIframe();
            };
            printWindow.addEventListener('afterprint', handleAfterPrint);
            activeCleanupTimer = window.setTimeout(() => cleanupPrintIframe(), 60_000);
            try {
                printWindow.focus();
                printWindow.print();
                resolve();
            } catch (error) {
                cleanupPrintIframe();
                reject(error instanceof Error ? error : new Error('Falha ao iniciar a impressão.'));
            }
        };
        iframe.srcdoc = html;
        window.document.body.appendChild(iframe);
    });
}
