import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type { ApiPatient, ApiPatientClinicalEvolution } from '../types';
import { BIOLOGICAL_SEX_LABELS, calculateAge, getPatientDisplayName } from './clinical';
import { CONSULTATION_TYPE_LABELS, formatVitalSignsSummary } from './clinicalEvolutions';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

export interface PrintClinicalEvolutionsParams {
    patient: ApiPatient;
    evolutions: readonly ApiPatientClinicalEvolution[];
    title: string;
    subtitle?: string;
    emittedByName?: string | null;
    truncated?: boolean;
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

function renderEvolutionBlock(
    evolution: ApiPatientClinicalEvolution,
    index: number,
    total: number,
): string {
    const typeLabel = CONSULTATION_TYPE_LABELS[evolution.consultationType];
    const occurredLabel = formatDateTime(evolution.occurredAt);
    const authorName = evolution.author?.name ?? 'Profissional da equipe';
    const departmentName = evolution.department?.name ?? null;
    const vitals = formatVitalSignsSummary(evolution.vitalSigns);
    const sortedDiagnoses = [...evolution.diagnoses].sort(
        (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
    );
    const wasEdited = Boolean(evolution.updatedBy) && evolution.updatedAt !== evolution.createdAt;

    const vitalsHtml =
        vitals.length > 0
            ? `<div class="vitals-box">
                    <div class="section-label">Sinais vitais e antropometria</div>
                    <div class="vitals-grid">
                        ${vitals
                            .map(
                                (item) =>
                                    `<span class="vital-chip${item.abnormal ? ' vital-abnormal' : ''}"><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(item.value)}</span>`,
                            )
                            .join('')}
                    </div>
               </div>`
            : '';

    const diagnosesHtml =
        sortedDiagnoses.length > 0
            ? `<div class="diagnoses-box">
                    <div class="section-label">Diagnósticos (CID-10)</div>
                    <ul class="diagnoses-list">
                        ${sortedDiagnoses
                            .map(
                                (diag) =>
                                    `<li><span class="cid-code">${escapeHtml(diag.code)}</span> ${escapeHtml(diag.description)}${diag.isPrimary ? ' <span class="primary-tag">(Principal)</span>' : ''}</li>`,
                            )
                            .join('')}
                    </ul>
               </div>`
            : '';

    const objectiveHtml = evolution.objective
        ? `<div class="soap-item">
                <div class="soap-title">O — Objetivo / Exame físico</div>
                <div class="soap-text">${escapeHtml(evolution.objective)}</div>
           </div>`
        : '';

    const chiefComplaintHtml = evolution.chiefComplaint
        ? `<div class="complaint"><strong>Queixa principal:</strong> ${escapeHtml(evolution.chiefComplaint)}</div>`
        : '';

    const editedHtml = wasEdited
        ? `<div class="edited-note">Última edição por ${escapeHtml(evolution.updatedBy?.name ?? 'Profissional da equipe')} em ${escapeHtml(formatDateTime(evolution.updatedAt))}</div>`
        : '';

    const counterHtml =
        total > 1 ? `<span class="ev-counter">Evolução ${index + 1} de ${total}</span>` : '';

    return `<article class="evolution-card">
        <header class="evolution-header">
            <div class="evolution-header-top">
                <span class="type-badge">${escapeHtml(typeLabel)}</span>
                ${departmentName ? `<span class="dept-badge">${escapeHtml(departmentName)}</span>` : ''}
                ${counterHtml}
            </div>
            <div class="evolution-meta">
                <span><strong>Data/Hora:</strong> ${escapeHtml(occurredLabel)}</span>
                <span><strong>Profissional:</strong> ${escapeHtml(authorName)}</span>
            </div>
            ${chiefComplaintHtml}
        </header>
        ${vitalsHtml}
        <div class="soap-grid">
            <div class="soap-item">
                <div class="soap-title">S — Subjetivo</div>
                <div class="soap-text">${escapeHtml(evolution.subjective)}</div>
            </div>
            ${objectiveHtml}
            <div class="soap-item">
                <div class="soap-title">A — Avaliação / Hipóteses</div>
                <div class="soap-text">${escapeHtml(evolution.assessment)}</div>
            </div>
            ${diagnosesHtml}
            <div class="soap-item">
                <div class="soap-title">P — Plano / Conduta</div>
                <div class="soap-text">${escapeHtml(evolution.plan)}</div>
            </div>
        </div>
        ${editedHtml}
    </article>`;
}

export function buildClinicalEvolutionsPrintHtml({
    patient,
    evolutions,
    title,
    subtitle,
    emittedByName,
    truncated = false,
}: PrintClinicalEvolutionsParams): string {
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
    const signatureAuthorName =
        evolutions.length > 0
            ? (evolutions[0].author?.name ?? 'Profissional responsável')
            : 'Profissional responsável';

    const truncatedNotice = truncated
        ? `<div class="truncated-warning">Atenção: foram exibidas as 500 evoluções mais recentes deste profissional.</div>`
        : '';

    const evolutionsHtml = evolutions
        .map((ev, index) => renderEvolutionBlock(ev, index, evolutions.length))
        .join('');

    return `<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)} — ${escapeHtml(displayName)}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 14mm 14mm 16mm 14mm;
        }
        * {
            box-sizing: border-box;
        }
        body {
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
            color: #0f172a;
            font-size: 11px;
            line-height: 1.45;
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
            margin-bottom: 12px;
        }
        .brand-logo {
            display: block;
            height: 44px;
            width: auto;
            max-width: 200px;
            object-fit: contain;
            margin: 0 0 6px 0;
        }
        .clinic-name {
            font-size: 16px;
            font-weight: 700;
            letter-spacing: -0.01em;
            margin: 0;
        }
        .clinic-address {
            font-size: 10px;
            color: #475569;
            margin: 2px 0 0 0;
        }
        .doc-title {
            font-size: 13px;
            font-weight: 600;
            color: #334155;
            margin: 2px 0 0 0;
        }
        .doc-subtitle {
            font-size: 10.5px;
            color: #475569;
            margin: 2px 0 0 0;
        }
        .doc-emission {
            text-align: right;
            font-size: 9.5px;
            color: #475569;
            white-space: nowrap;
        }
        .patient-box {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 9px 12px;
            margin-bottom: 14px;
            background: #f8fafc;
        }
        .patient-name {
            font-size: 13px;
            font-weight: 700;
            margin: 0 0 4px 0;
        }
        .patient-civil {
            font-size: 10px;
            color: #475569;
            margin: -2px 0 5px 0;
        }
        .patient-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 6px 18px;
            font-size: 10.5px;
            color: #1e293b;
        }
        .truncated-warning {
            border: 1px solid #f59e0b;
            background: #fffbeb;
            color: #92400e;
            padding: 7px 10px;
            border-radius: 5px;
            font-size: 10px;
            font-weight: 600;
            margin-bottom: 12px;
        }
        .evolution-card {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 11px 13px;
            margin-bottom: 12px;
            break-inside: avoid;
        }
        .evolution-header {
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 7px;
            margin-bottom: 8px;
        }
        .evolution-header-top {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            margin-bottom: 4px;
        }
        .type-badge {
            display: inline-block;
            border: 1px solid #94a3b8;
            background: #f1f5f9;
            color: #0f172a;
            font-weight: 700;
            font-size: 9.5px;
            padding: 1px 6px;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        .dept-badge {
            display: inline-block;
            background: #e2e8f0;
            color: #1e293b;
            font-weight: 600;
            font-size: 9.5px;
            padding: 2px 6px;
            border-radius: 4px;
        }
        .ev-counter {
            margin-left: auto;
            font-size: 9.5px;
            font-weight: 600;
            color: #64748b;
        }
        .evolution-meta {
            display: flex;
            flex-wrap: wrap;
            gap: 4px 18px;
            font-size: 10.5px;
            color: #334155;
        }
        .complaint {
            margin-top: 5px;
            font-size: 11px;
            color: #0f172a;
        }
        .section-label {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #475569;
            margin-bottom: 4px;
        }
        .vitals-box {
            border: 1px solid #e2e8f0;
            background: #f8fafc;
            border-radius: 5px;
            padding: 6px 9px;
            margin-bottom: 8px;
        }
        .vitals-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 4px 10px;
            font-size: 10px;
        }
        .vital-chip {
            color: #1e293b;
        }
        .vital-abnormal {
            color: #9f1239;
            font-weight: 700;
        }
        .soap-grid {
            display: flex;
            flex-direction: column;
            gap: 7px;
        }
        .soap-item {
            break-inside: avoid;
        }
        .soap-title {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: #334155;
            margin-bottom: 2px;
        }
        .soap-text {
            font-size: 11px;
            color: #0f172a;
            white-space: pre-wrap;
            word-break: break-word;
        }
        .diagnoses-box {
            border-top: 1px dashed #cbd5e1;
            padding-top: 6px;
        }
        .diagnoses-list {
            margin: 0;
            padding-left: 16px;
            font-size: 10.5px;
        }
        .diagnoses-list li {
            margin-bottom: 2px;
        }
        .cid-code {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-weight: 700;
        }
        .primary-tag {
            font-weight: 700;
            color: #1e293b;
        }
        .edited-note {
            margin-top: 8px;
            padding-top: 5px;
            border-top: 1px solid #e2e8f0;
            font-size: 9.5px;
            color: #64748b;
        }
        .signature-area {
            margin-top: 26px;
            display: flex;
            justify-content: flex-end;
            break-inside: avoid;
        }
        .signature-box {
            width: 260px;
            text-align: center;
            border-top: 1px solid #334155;
            padding-top: 5px;
            font-size: 10px;
            color: #334155;
        }
        .signature-name {
            font-weight: 700;
            color: #0f172a;
        }
        .doc-footer {
            margin-top: 16px;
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
            <p class="doc-title">${escapeHtml(title)}</p>
            ${subtitle ? `<p class="doc-subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <div class="doc-emission">
            <div>Emitido em ${escapeHtml(emittedAt)}</div>
            ${emittedByName ? `<div>Por: ${escapeHtml(emittedByName)}</div>` : ''}
        </div>
    </header>
    <section class="patient-box">
        <div class="patient-name">${escapeHtml(displayName)}</div>
        ${hasSocialName ? `<div class="patient-civil">Nome civil: ${escapeHtml(patient.fullName)}</div>` : ''}
        <div class="patient-grid">
            <span><strong>CPF:</strong> ${escapeHtml(formatCpfDisplay(patient.cpf))}</span>
            <span><strong>Nascimento:</strong> ${escapeHtml(formatDateBr(patient.birthDate))} (${escapeHtml(ageLabel)})</span>
            <span><strong>Sexo biológico:</strong> ${escapeHtml(BIOLOGICAL_SEX_LABELS[patient.biologicalSex])}</span>
            <span><strong>Telefone:</strong> ${escapeHtml(formatPhoneMask(patient.phone))}</span>
        </div>
    </section>
    ${truncatedNotice}
    <main>${evolutionsHtml}</main>
    <div class="signature-area">
        <div class="signature-box">
            <div class="signature-name">${escapeHtml(signatureAuthorName)}</div>
            <div>Assinatura e carimbo do profissional</div>
        </div>
    </div>
    <footer class="doc-footer">
        <span>Documento clínico confidencial — sigilo profissional e LGPD (Lei nº 13.709/2018).</span>
        <span>${evolutions.length} ${evolutions.length === 1 ? 'registro' : 'registros'}</span>
    </footer>
</body>
</html>`;
}

export function printClinicalEvolutions(params: PrintClinicalEvolutionsParams): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildClinicalEvolutionsPrintHtml(params);
        const iframe = document.createElement('iframe');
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
        document.body.appendChild(iframe);
    });
}
