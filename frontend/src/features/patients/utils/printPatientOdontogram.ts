import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type { ApiPatient, OdontogramDentitionMode, OdontogramTeethMap } from '../types';
import { calculateAge, getPatientDisplayName } from './clinical';
import {
    summarizeOdontogram,
    SURFACE_CONDITION_META,
    SURFACE_LABELS,
    TOOTH_STATUS_META,
} from './odontogram';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

export interface PrintPatientOdontogramParams {
    patient: ApiPatient;
    title: string;
    recordedAt: string;
    dentitionMode: OdontogramDentitionMode;
    teeth: OdontogramTeethMap;
    generalNotes: string | null;
    professionalName: string;
    professionalCouncil: string | null;
    updatedAt?: string | null;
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

export function buildPatientOdontogramPrintHtml({
    patient,
    title,
    recordedAt,
    dentitionMode,
    teeth,
    generalNotes,
    professionalName,
    professionalCouncil,
    updatedAt,
}: PrintPatientOdontogramParams): string {
    const clinicName = CLINIC_NAME;
    const logoUrl = getBrandPrintLogoUrl();
    const brandLogoHtml = logoUrl
        ? `<img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(clinicName)}" />`
        : '';
    const displayName = getPatientDisplayName(patient);
    const hasSocialName = Boolean(patient.socialName?.trim());
    const age = calculateAge(patient.birthDate);
    const ageLabel = age !== null ? `${age} ${age === 1 ? 'ano' : 'anos'}` : '—';
    const emittedAt = formatDateTime(new Date().toISOString(), { withSeconds: false });
    const dentitionLabel =
        dentitionMode === 'deciduous'
            ? 'Dentição Decídua (20 dentes)'
            : 'Dentição Permanente (32 dentes)';

    const summary = summarizeOdontogram(teeth);

    const legendItems = Object.entries(SURFACE_CONDITION_META)
        .filter(([key]) => key !== 'healthy')
        .map(
            ([, meta]) =>
                `<span class="legend-item"><span class="legend-dot" style="background:${meta.fillHex}"></span>${escapeHtml(meta.label)}</span>`,
        )
        .join('');

    const rowsHtml =
        summary.length > 0
            ? `<table class="teeth-table">
                <thead>
                    <tr>
                        <th style="width:62px">Dente</th>
                        <th>Identificação anatômica</th>
                        <th style="width:140px">Condição geral</th>
                        <th>Faces alteradas</th>
                        <th>Observações</th>
                    </tr>
                </thead>
                <tbody>
                    ${summary
                        .map((item) => {
                            const statusLabel = TOOTH_STATUS_META[item.status].label;
                            const surfacesText =
                                item.changedSurfaces.length > 0
                                    ? item.changedSurfaces
                                          .map(
                                              (s) =>
                                                  `${SURFACE_LABELS[s.surface]}: ${SURFACE_CONDITION_META[s.condition].label}`,
                                          )
                                          .join(' · ')
                                    : '—';
                            return `<tr>
                                <td class="fdi-cell">${escapeHtml(item.code)}</td>
                                <td>${escapeHtml(item.name)}</td>
                                <td>${escapeHtml(statusLabel)}</td>
                                <td>${escapeHtml(surfacesText)}</td>
                                <td>${item.notes ? escapeHtml(item.notes) : '—'}</td>
                            </tr>`;
                        })
                        .join('')}
                </tbody>
            </table>`
            : `<div class="empty-note">Nenhuma alteração clínica registrada no odontograma. Todos os dentes constam como hígidos/presentes.</div>`;

    const notesHtml = generalNotes?.trim()
        ? `<div class="notes-box">
            <div class="section-label">Observações gerais do odontograma</div>
            <div class="notes-text">${escapeHtml(generalNotes.trim())}</div>
           </div>`
        : '';

    return `<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8" />
    <title>Odontograma — ${escapeHtml(displayName)}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 14mm 14mm 16mm 14mm;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
            color: #0f172a;
            font-size: 11px;
            line-height: 1.5;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .doc-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 16px;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 10px;
            margin-bottom: 14px;
        }
        .brand-logo { display: block; height: 44px; width: auto; max-width: 200px; object-fit: contain; margin: 0 0 6px 0; }
        .clinic-name { font-size: 17px; font-weight: 700; margin: 0; }
        .clinic-address { font-size: 10px; color: #475569; margin: 2px 0 0 0; }
        .doc-title { font-size: 14px; font-weight: 700; color: #1e293b; margin: 2px 0 0 0; }
        .doc-subtitle { font-size: 10.5px; color: #475569; margin: 2px 0 0 0; }
        .doc-emission { text-align: right; font-size: 9.5px; color: #475569; white-space: nowrap; }
        .patient-box {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 9px 12px;
            margin-bottom: 14px;
            background: #f8fafc;
        }
        .patient-name { font-size: 13px; font-weight: 700; margin: 0 0 4px 0; }
        .patient-civil { font-size: 10px; color: #475569; margin: -2px 0 5px 0; }
        .patient-grid { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 10.5px; color: #1e293b; }
        .legend-bar {
            display: flex;
            flex-wrap: wrap;
            gap: 8px 14px;
            margin-bottom: 14px;
            padding: 7px 10px;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            font-size: 10px;
        }
        .legend-item { display: inline-flex; align-items: center; gap: 5px; }
        .legend-dot { width: 10px; height: 10px; border-radius: 2px; border: 1px solid #64748b; display: inline-block; }
        .teeth-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
            font-size: 10.5px;
        }
        .teeth-table th, .teeth-table td {
            border: 1px solid #cbd5e1;
            padding: 6px 8px;
            text-align: left;
            vertical-align: top;
        }
        .teeth-table th {
            background: #f1f5f9;
            font-weight: 700;
            font-size: 10px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: #334155;
        }
        .fdi-cell {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-weight: 700;
            text-align: center !important;
        }
        .empty-note {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 12px;
            background: #f8fafc;
            color: #475569;
            margin-bottom: 14px;
        }
        .section-label {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #475569;
            margin-bottom: 4px;
        }
        .notes-box {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 9px 12px;
            margin-bottom: 18px;
            break-inside: avoid;
        }
        .notes-text { white-space: pre-wrap; word-break: break-word; color: #1e293b; }
        .signature-section { margin-top: 30px; break-inside: avoid; }
        .signature-box {
            margin-left: auto;
            min-width: 280px;
            max-width: 100%;
            width: fit-content;
            text-align: center;
            border-top: 1px solid #334155;
            padding: 6px 14px 0 14px;
            font-size: 10px;
            color: #334155;
        }
        .signature-name { font-weight: 700; font-size: 11px; color: #0f172a; }
        .signature-council {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-size: 10px;
            margin-top: 2px;
            white-space: normal;
            overflow-wrap: anywhere;
        }
        .doc-footer {
            margin-top: 20px;
            padding-top: 6px;
            border-top: 1px solid #e2e8f0;
            font-size: 9px;
            color: #64748b;
            display: flex;
            justify-content: space-between;
            gap: 12px;
        }
    </style>
</head>
<body>
    <header class="doc-header">
        <div>
            ${brandLogoHtml}
            <h1 class="clinic-name">${escapeHtml(clinicName)}</h1>
            <p class="clinic-address">${escapeHtml(CLINIC_ADDRESS)}</p>
            <p class="doc-title">${escapeHtml(title || 'Odontograma (Padrão FDI)')}</p>
            <p class="doc-subtitle">${escapeHtml(dentitionLabel)} · Avaliação em ${escapeHtml(formatDateTime(recordedAt, { withSeconds: false }))}</p>
        </div>
        <div class="doc-emission">
            <div>Emitido em ${escapeHtml(emittedAt)}</div>
            ${updatedAt ? `<div>Atualizado em ${escapeHtml(formatDateTime(updatedAt, { withSeconds: false }))}</div>` : ''}
        </div>
    </header>
    <section class="patient-box">
        <div class="patient-name">${escapeHtml(displayName)}</div>
        ${hasSocialName ? `<div class="patient-civil">Nome civil: ${escapeHtml(patient.fullName)}</div>` : ''}
        <div class="patient-grid">
            <span><strong>CPF:</strong> ${escapeHtml(formatCpfDisplay(patient.cpf))}</span>
            <span><strong>Nascimento:</strong> ${escapeHtml(formatDateBr(patient.birthDate))} (${escapeHtml(ageLabel)})</span>
            <span><strong>Telefone:</strong> ${escapeHtml(formatPhoneMask(patient.phone))}</span>
        </div>
    </section>
    <div class="legend-bar">${legendItems}</div>
    ${rowsHtml}
    ${notesHtml}
    <div class="signature-section">
        <div class="signature-box">
            <div class="signature-name">${escapeHtml(professionalName)}</div>
            ${professionalCouncil ? `<div class="signature-council">${escapeHtml(professionalCouncil)}</div>` : ''}
            <div>Assinatura e carimbo do profissional</div>
        </div>
    </div>
    <footer class="doc-footer">
        <span>Documento clínico confidencial — sigilo profissional e LGPD (Lei nº 13.709/2018).</span>
        <span>${summary.length} ${summary.length === 1 ? 'dente alterado' : 'dentes alterados'}</span>
    </footer>
</body>
</html>`;
}

export function printPatientOdontogram(params: PrintPatientOdontogramParams): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildPatientOdontogramPrintHtml(params);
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
