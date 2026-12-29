import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type { AnthropometryMeasurements, ApiPatient } from '../types';
import {
    CIRCUMFERENCE_FIELD_GROUPS,
    computeAssessmentMetrics,
    SKINFOLD_FIELD_META,
    SKINFOLD_PROTOCOL_LABELS,
} from './anthropometry';
import { BIOLOGICAL_SEX_LABELS, calculateAge, getPatientDisplayName } from './clinical';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

export interface PrintPatientAnthropometryParams {
    patient: ApiPatient;
    title: string;
    recordedAt: string;
    measurements: AnthropometryMeasurements;
    notes: string | null;
    professionalName: string;
    professionalCouncil: string | null;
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

export function buildPatientAnthropometryPrintHtml({
    patient,
    title,
    recordedAt,
    measurements,
    notes,
    professionalName,
    professionalCouncil,
}: PrintPatientAnthropometryParams): string {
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
    const metrics = computeAssessmentMetrics(measurements, patient, new Date(recordedAt));

    const indicatorsHtml = `<div class="kpi-grid">
        <div class="kpi-card">
            <div class="kpi-label">Peso / Estatura</div>
            <div class="kpi-value">${measurements.weightKg !== null ? `${measurements.weightKg.toFixed(1)} kg` : '—'} · ${measurements.heightCm !== null ? `${measurements.heightCm.toFixed(1)} cm` : '—'}</div>
        </div>
        <div class="kpi-card">
            <div class="kpi-label">IMC</div>
            <div class="kpi-value">${metrics.bmi ? `${metrics.bmi.value.toFixed(1)} kg/m²` : '—'}</div>
            ${metrics.bmi ? `<div class="kpi-sub">${escapeHtml(metrics.bmi.classification)}</div>` : ''}
        </div>
        <div class="kpi-card">
            <div class="kpi-label">% Gordura Corporal</div>
            <div class="kpi-value">${metrics.bodyComposition ? `${metrics.bodyComposition.bodyFatPercent.toFixed(1)}%` : '—'}</div>
            ${
                metrics.bodyComposition
                    ? `<div class="kpi-sub">${escapeHtml(metrics.bodyComposition.sourceLabel)}${
                          metrics.bodyComposition.leanMassKg !== null &&
                          metrics.bodyComposition.fatMassKg !== null
                              ? ` · Magra ${metrics.bodyComposition.leanMassKg} kg / Gorda ${metrics.bodyComposition.fatMassKg} kg`
                              : ''
                      }</div>`
                    : ''
            }
        </div>
        <div class="kpi-card">
            <div class="kpi-label">RCQ / RCE / TMB</div>
            <div class="kpi-value">${metrics.whr ? metrics.whr.value.toFixed(2) : '—'} · ${metrics.whtr ? metrics.whtr.value.toFixed(2) : '—'}</div>
            <div class="kpi-sub">${metrics.bmrKcal ? `TMB (Mifflin): ${metrics.bmrKcal} kcal/dia` : 'TMB não calculada'}</div>
        </div>
    </div>`;

    const circRows = CIRCUMFERENCE_FIELD_GROUPS.flatMap((group) =>
        group.fields
            .filter((f) => measurements.circumferences[f.key] !== null)
            .map(
                (f) =>
                    `<tr><td>${escapeHtml(group.groupLabel)}</td><td>${escapeHtml(f.label)}</td><td class="num">${measurements.circumferences[f.key]?.toFixed(1)}</td></tr>`,
            ),
    );

    const circTableHtml =
        circRows.length > 0
            ? `<section class="block">
                <h2 class="block-title">Perímetros / Circunferências</h2>
                <table class="data-table">
                    <thead><tr><th>Segmento</th><th>Medida</th><th style="width:90px">Valor (cm)</th></tr></thead>
                    <tbody>${circRows.join('')}</tbody>
                </table>
               </section>`
            : '';

    const skinfoldRows = SKINFOLD_FIELD_META.filter(
        (f) => measurements.skinfolds[f.key] !== null,
    ).map(
        (f) =>
            `<tr><td>${escapeHtml(f.label)}</td><td class="num">${measurements.skinfolds[f.key]?.toFixed(1)}</td></tr>`,
    );

    const skinfoldsTableHtml =
        skinfoldRows.length > 0 || measurements.skinfolds.protocol !== 'none'
            ? `<section class="block">
                <h2 class="block-title">Dobras Cutâneas (${escapeHtml(SKINFOLD_PROTOCOL_LABELS[measurements.skinfolds.protocol])})</h2>
                ${
                    skinfoldRows.length > 0
                        ? `<table class="data-table">
                            <thead><tr><th>Dobra cutânea</th><th style="width:90px">Valor (mm)</th></tr></thead>
                            <tbody>${skinfoldRows.join('')}</tbody>
                           </table>`
                        : '<p class="muted">Protocolo selecionado sem dobras registradas.</p>'
                }
               </section>`
            : '';

    const bio = measurements.bioimpedance;
    const bioEntries = [
        bio.bodyFatPercent !== null
            ? { label: '% de Gordura Corporal', value: `${bio.bodyFatPercent.toFixed(1)}%` }
            : null,
        bio.muscleMassKg !== null
            ? { label: 'Massa Muscular', value: `${bio.muscleMassKg.toFixed(1)} kg` }
            : null,
        bio.bodyWaterPercent !== null
            ? { label: '% de Água Corporal', value: `${bio.bodyWaterPercent.toFixed(1)}%` }
            : null,
        bio.visceralFatLevel !== null
            ? { label: 'Nível de Gordura Visceral', value: String(bio.visceralFatLevel) }
            : null,
    ].filter((x): x is { label: string; value: string } => x !== null);

    const bioHtml =
        bioEntries.length > 0
            ? `<section class="block">
                <h2 class="block-title">Bioimpedância</h2>
                <table class="data-table">
                    <thead><tr><th>Parâmetro</th><th style="width:120px">Resultado</th></tr></thead>
                    <tbody>${bioEntries.map((item) => `<tr><td>${escapeHtml(item.label)}</td><td class="num">${escapeHtml(item.value)}</td></tr>`).join('')}</tbody>
                </table>
               </section>`
            : '';

    const notesHtml = notes?.trim()
        ? `<div class="notes-box">
            <div class="section-label">Observações e conduta</div>
            <div class="notes-text">${escapeHtml(notes.trim())}</div>
           </div>`
        : '';

    return `<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)} — ${escapeHtml(displayName)}</title>
    <style>
        @page { size: A4 portrait; margin: 14mm 14mm 16mm 14mm; }
        * { box-sizing: border-box; }
        body {
            margin: 0; padding: 0;
            font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
            color: #0f172a; font-size: 11px; line-height: 1.5; background: #ffffff;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .doc-header {
            display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
            border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px;
        }
        .brand-logo { display: block; height: 44px; width: auto; max-width: 200px; object-fit: contain; margin: 0 0 6px 0; }
        .clinic-name { font-size: 17px; font-weight: 700; margin: 0; }
        .clinic-address { font-size: 10px; color: #475569; margin: 2px 0 0 0; }
        .doc-title { font-size: 14px; font-weight: 700; color: #1e293b; margin: 2px 0 0 0; }
        .doc-subtitle { font-size: 10.5px; color: #475569; margin: 2px 0 0 0; }
        .doc-emission { text-align: right; font-size: 9.5px; color: #475569; white-space: nowrap; }
        .patient-box {
            border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 12px;
            margin-bottom: 14px; background: #f8fafc;
        }
        .patient-name { font-size: 13px; font-weight: 700; margin: 0 0 4px 0; }
        .patient-civil { font-size: 10px; color: #475569; margin: -2px 0 5px 0; }
        .patient-grid { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 10.5px; color: #1e293b; }
        .kpi-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px; }
        .kpi-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
        .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #475569; }
        .kpi-value { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px; }
        .kpi-sub { font-size: 10px; color: #334155; margin-top: 2px; }
        .block { margin-bottom: 14px; break-inside: avoid; }
        .block-title { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #1e293b; margin: 0 0 6px 0; }
        .data-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
        .data-table th, .data-table td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; }
        .data-table th { background: #f1f5f9; font-weight: 700; font-size: 9.5px; text-transform: uppercase; color: #334155; }
        .num { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 700; text-align: right !important; }
        .muted { color: #64748b; font-size: 10.5px; }
        .section-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px; }
        .notes-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 12px; margin-bottom: 16px; break-inside: avoid; }
        .notes-text { white-space: pre-wrap; word-break: break-word; color: #1e293b; }
        .signature-section { margin-top: 28px; break-inside: avoid; }
        .signature-box {
            margin-left: auto; min-width: 280px; max-width: 100%; width: fit-content;
            text-align: center; border-top: 1px solid #334155; padding: 6px 14px 0 14px;
            font-size: 10px; color: #334155;
        }
        .signature-name { font-weight: 700; font-size: 11px; color: #0f172a; }
        .signature-council {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-size: 10px; margin-top: 2px; white-space: normal; overflow-wrap: anywhere;
        }
        .doc-footer {
            margin-top: 18px; padding-top: 6px; border-top: 1px solid #e2e8f0;
            font-size: 9px; color: #64748b; display: flex; justify-content: space-between; gap: 12px;
        }
    </style>
</head>
<body>
    <header class="doc-header">
        <div>
            ${brandLogoHtml}
            <h1 class="clinic-name">${escapeHtml(clinicName)}</h1>
            <p class="clinic-address">${escapeHtml(CLINIC_ADDRESS)}</p>
            <p class="doc-title">${escapeHtml(title || 'Avaliação Antropométrica')}</p>
            <p class="doc-subtitle">Avaliação realizada em ${escapeHtml(formatDateTime(recordedAt, { withSeconds: false }))}</p>
        </div>
        <div class="doc-emission">
            <div>Emitido em ${escapeHtml(emittedAt)}</div>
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
    ${indicatorsHtml}
    ${circTableHtml}
    ${skinfoldsTableHtml}
    ${bioHtml}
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
        <span>Avaliação Antropométrica</span>
    </footer>
</body>
</html>`;
}

export function printPatientAnthropometry(params: PrintPatientAnthropometryParams): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildPatientAnthropometryPrintHtml(params);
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
