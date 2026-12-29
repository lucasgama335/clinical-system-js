import { APP_NAME, CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import type { ApiProfessionalPayoutDetail } from '../types';
import { formatBpsToPercent, formatCentsToBRL } from './money';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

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

export function buildProfessionalPayoutPrintHtml(payout: ApiProfessionalPayoutDetail): string {
    const clinicName = CLINIC_NAME;
    const logoUrl = getBrandPrintLogoUrl();
    const brandLogoHtml = logoUrl
        ? `<img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(clinicName)}" />`
        : '';
    const emittedAt = formatDateTime(new Date().toISOString(), { withSeconds: false });
    const paidAtFormatted = formatDateTime(payout.paidAt, { withSeconds: false });
    const councilLabel = formatProfessionalCouncilLabel(payout);
    const statusLabel = payout.status === 'cancelled' ? 'ESTORNADO / CANCELADO' : 'QUITADO';

    const rowsHtml = payout.itemsSnapshot
        .map((item) => {
            const basePct = `${formatBpsToPercent(item.professionalPercentageBps)} (${item.commissionBase === 'net' ? 'Líq.' : 'Bruto'})`;
            return `<tr>
                <td>${escapeHtml(formatDateTime(item.occurredAt, { withSeconds: false }))}</td>
                <td>${escapeHtml(item.patientName)}</td>
                <td>
                    <strong>${item.quantity}x ${escapeHtml(item.serviceName)}</strong>
                    ${item.materialCostNotes ? `<div class="sub">${escapeHtml(item.materialCostNotes)}</div>` : ''}
                </td>
                <td class="num">${escapeHtml(formatCentsToBRL(item.grossAmountCents))}</td>
                <td class="num">${escapeHtml(formatCentsToBRL(item.allocatedFeeCents))}</td>
                <td class="num">${escapeHtml(formatCentsToBRL(item.materialCostCents))}</td>
                <td class="num">${escapeHtml(formatCentsToBRL(item.commissionBaseAmountCents))}</td>
                <td class="num">${escapeHtml(basePct)}</td>
                <td class="num strong">${escapeHtml(formatCentsToBRL(item.professionalAmountCents))}</td>
            </tr>`;
        })
        .join('');

    const notesSection = payout.notes
        ? `<div class="box">
            <div class="box-title">Observações do Lote</div>
            <p>${escapeHtml(payout.notes)}</p>
           </div>`
        : '';

    const cancelSection =
        payout.status === 'cancelled' && payout.cancellationReason
            ? `<div class="box alert">
                <div class="box-title">Motivo do Estorno</div>
                <p>${escapeHtml(payout.cancellationReason)}</p>
               </div>`
            : '';

    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Demonstrativo de Repasse — ${escapeHtml(payout.professionalName)}</title>
<style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #0f172a;
        font-size: 11px;
        line-height: 1.45;
    }
    .doc-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        border-bottom: 2px solid #0f172a;
        padding-bottom: 10px;
        margin-bottom: 12px;
    }
    .brand-logo { display: block; height: 44px; width: auto; max-width: 200px; object-fit: contain; margin: 0 0 6px 0; }
    .clinic-name { font-size: 16px; font-weight: 700; }
    .clinic-address { font-size: 10px; color: #475569; margin-top: 2px; }
    .doc-title { font-size: 13px; font-weight: 600; color: #334155; margin-top: 2px; }
    .meta-right { text-align: right; font-size: 10px; color: #475569; }
    .status-pill {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        border: 1px solid ${payout.status === 'cancelled' ? '#dc2626' : '#059669'};
        color: ${payout.status === 'cancelled' ? '#991b1b' : '#065f46'};
        background: ${payout.status === 'cancelled' ? '#fef2f2' : '#ecfdf5'};
    }
    .info-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        padding: 10px;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        background: #f8fafc;
        margin-bottom: 12px;
    }
    .info-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 600; }
    .info-val { font-size: 11px; font-weight: 600; color: #0f172a; }
    .kpi-grid {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 8px;
        margin-bottom: 14px;
    }
    .kpi-card {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        padding: 8px;
        background: #ffffff;
    }
    .kpi-card.highlight {
        border-color: #059669;
        background: #ecfdf5;
    }
    .kpi-val { font-size: 13px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 14px;
    }
    th, td {
        border: 1px solid #cbd5e1;
        padding: 6px 6px;
        text-align: left;
        vertical-align: top;
        font-size: 10px;
    }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .strong { font-weight: 700; color: #0f172a; }
    .sub { font-size: 9px; color: #64748b; }
    .box {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        padding: 8px 10px;
        margin-bottom: 12px;
    }
    .box.alert { border-color: #fca5a5; background: #fef2f2; color: #7f1d1d; }
    .box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; margin-bottom: 2px; }
    .signatures {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 28px;
        margin-top: 32px;
        page-break-inside: avoid;
    }
    .sig-box {
        border-top: 1px solid #0f172a;
        padding-top: 6px;
        text-align: center;
        font-size: 10px;
    }
    .sig-name { font-weight: 700; font-size: 11px; }
    .doc-footer {
        margin-top: 18px;
        padding-top: 8px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        font-size: 9px;
        color: #64748b;
    }
</style>
</head>
<body>
    <header class="doc-header">
        <div>
            ${brandLogoHtml}
            <div class="clinic-name">${escapeHtml(clinicName)}</div>
            <div class="clinic-address">${escapeHtml(CLINIC_ADDRESS)}</div>
            <div class="doc-title">Demonstrativo e Recibo de Repasse Profissional</div>
        </div>
        <div class="meta-right">
            <span class="status-pill">${statusLabel}</span>
            <div style="margin-top:4px;">Lote: ${escapeHtml(payout.id.slice(0, 8))}</div>
            <div>Emitido em ${escapeHtml(emittedAt)}</div>
        </div>
    </header>

    <section class="info-grid">
        <div>
            <div class="info-label">Profissional</div>
            <div class="info-val">${escapeHtml(payout.professionalName)}</div>
            ${councilLabel ? `<div class="sub">${escapeHtml(councilLabel)}</div>` : ''}
        </div>
        <div>
            <div class="info-label">Período de competência</div>
            <div class="info-val">${escapeHtml(formatDateBr(payout.periodStart))} a ${escapeHtml(formatDateBr(payout.periodEnd))}</div>
            <div class="sub">${payout.itemsCount} item(ns) incluído(s)</div>
        </div>
        <div>
            <div class="info-label">Data do fechamento / pagamento</div>
            <div class="info-val">${escapeHtml(paidAtFormatted)}</div>
        </div>
    </section>

    <section class="kpi-grid">
        <div class="kpi-card">
            <div class="info-label">Bruto dos itens</div>
            <div class="kpi-val">${escapeHtml(formatCentsToBRL(payout.grossTotalCents))}</div>
        </div>
        <div class="kpi-card">
            <div class="info-label">Taxas deduzidas</div>
            <div class="kpi-val">- ${escapeHtml(formatCentsToBRL(payout.feeTotalCents))}</div>
        </div>
        <div class="kpi-card">
            <div class="info-label">Materiais / Lab</div>
            <div class="kpi-val">- ${escapeHtml(formatCentsToBRL(payout.materialCostTotalCents))}</div>
        </div>
        <div class="kpi-card">
            <div class="info-label">Líquido apurado</div>
            <div class="kpi-val">${escapeHtml(formatCentsToBRL(payout.netTotalCents))}</div>
        </div>
        <div class="kpi-card highlight">
            <div class="info-label">Total repassado</div>
            <div class="kpi-val">${escapeHtml(formatCentsToBRL(payout.professionalTotalCents))}</div>
        </div>
    </section>

    <table>
        <thead>
            <tr>
                <th>Competência</th>
                <th>Paciente / Pagador</th>
                <th>Serviço / Material</th>
                <th class="num">Bruto</th>
                <th class="num">Taxa</th>
                <th class="num">Material</th>
                <th class="num">Base Cálc.</th>
                <th class="num">Regra</th>
                <th class="num">Repasse</th>
            </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
    </table>

    ${notesSection}
    ${cancelSection}

    <section class="signatures">
        <div class="sig-box">
            <div class="sig-name">${escapeHtml(clinicName)}</div>
            <div>Responsável Financeiro</div>
        </div>
        <div class="sig-box">
            <div class="sig-name">${escapeHtml(payout.professionalName)}</div>
            ${councilLabel ? `<div>${escapeHtml(councilLabel)}</div>` : ''}
            <div>Assinatura de Recebimento</div>
        </div>
    </section>

    <footer class="doc-footer">
        <span>Documento administrativo financeiro — ${escapeHtml(APP_NAME)}</span>
        <span>Total líquido repassado: ${escapeHtml(formatCentsToBRL(payout.professionalTotalCents))}</span>
    </footer>
</body>
</html>`;
}

export function printProfessionalPayout(payout: ApiProfessionalPayoutDetail): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildProfessionalPayoutPrintHtml(payout);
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
            activeCleanupTimer = window.setTimeout(() => {
                cleanupPrintIframe();
            }, 60_000);
            try {
                printWindow.focus();
                printWindow.print();
                resolve();
            } catch (err) {
                cleanupPrintIframe();
                reject(err instanceof Error ? err : new Error('Falha ao iniciar a impressão.'));
            }
        };

        iframe.srcdoc = html;
        window.document.body.appendChild(iframe);
    });
}
