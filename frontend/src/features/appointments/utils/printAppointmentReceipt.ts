import avaleNosQrUrl from '@/assets/images/avale-nos-qr.png';
import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type { ApiAppointment } from '../types';
import { APPOINTMENT_STATUS_LABELS, APPOINTMENT_TYPE_LABELS } from './scheduleUtils';

export interface AppointmentReceiptPatientSummary {
    cpf?: string | null;
    phone?: string | null;
    coverageType?: 'particular' | 'convenio' | null;
    insuranceName?: string | null;
    insurancePlan?: string | null;
}

export interface AppointmentReceiptPrintInput {
    appointment: ApiAppointment;
    patient?: AppointmentReceiptPatientSummary | null;
    emittedAt?: Date;
}

const EXAM_PATIENT_GUIDE_BULLETS = [
    'O exame será entregue mediante a apresentação deste protocolo, ou apresentação de documento de identidade do responsável pelas informações, de seg. à quin. das 08h às 17h e sex. das 08h às 15h.',
    'A data de entrega dos resultados poderá ser alterada, devido a necessidades técnicas, sem aviso prévio.',
    'Caso seja necessário, autorizo o envio de minhas amostras para análise em outras instituições de referência.',
] as const;

const EXAM_PATIENT_GUIDE_FOOTER = [
    'IPG - Instituto Paulo Gomes, Praça Humberto Ferreira, nº 200, Centro, Estância/SE.',
    'Fones: (79) 3522-2143 / (79) 3522-5760 / (79) 99807-3037',
] as const;

let activePrintIframe: HTMLIFrameElement | null = null;
let activeCleanupTimer: number | null = null;

function cleanupPrintIframe(): void {
    if (activeCleanupTimer !== null) {
        window.clearTimeout(activeCleanupTimer);
        activeCleanupTimer = null;
    }
    if (activePrintIframe) {
        activePrintIframe.remove();
        activePrintIframe = null;
    }
}

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function resolvePrintAssetUrl(url: string): string {
    if (/^(data:|blob:|https?:)/i.test(url)) return url;
    if (typeof window === 'undefined') return url;
    try {
        return new URL(url, window.location.origin).href;
    } catch {
        return url;
    }
}

function buildProtocol(appointment: ApiAppointment): string {
    const datePart = appointment.date.replace(/\D/g, '').slice(0, 8) || '00000000';
    const idPart = appointment.id.replace(/-/g, '').slice(0, 8).toUpperCase() || 'SEMID';
    return `AG-${datePart}-${idPart}`;
}

function buildBrandHeaderHtml(compact = false): string {
    const logoUrl = getBrandPrintLogoUrl();
    const logoHtml = logoUrl
        ? `<img class="brand-logo${compact ? ' brand-logo-compact' : ''}" src="${escapeHtml(resolvePrintAssetUrl(logoUrl))}" alt="${escapeHtml(CLINIC_NAME)}" />`
        : '';
    return `<div class="brand">
        ${logoHtml}
        <div>
            <div class="clinic-name">${escapeHtml(CLINIC_NAME)}</div>
            <div class="clinic-address">${escapeHtml(CLINIC_ADDRESS)}</div>
        </div>
    </div>`;
}

function buildAppointmentDataHtml(
    input: AppointmentReceiptPrintInput,
    options: { compact?: boolean } = {},
): string {
    const { appointment, patient } = input;
    const includeExamForecast = appointment.type === 'exam';
    const patientContactParts = [
        patient?.cpf ? `CPF: ${formatCpfDisplay(patient.cpf)}` : null,
        patient?.phone ? `Telefone: ${formatPhoneMask(patient.phone)}` : null,
    ].filter((value): value is string => Boolean(value));
    const coverageLabel =
        patient?.coverageType === 'convenio'
            ? [patient.insuranceName || 'Convênio', patient.insurancePlan].filter(Boolean).join(' · ')
            : patient?.coverageType === 'particular'
              ? 'Particular'
              : null;
    const notes = appointment.notes?.trim();

    return `<div class="data-grid${options.compact ? ' data-grid-compact' : ''}">
        <div><span class="label">Paciente</span><span class="value strong">${escapeHtml(appointment.patientName)}</span></div>
        <div><span class="label">Protocolo</span><span class="value protocol">${escapeHtml(buildProtocol(appointment))}</span></div>
        <div><span class="label">Data</span><span class="value">${escapeHtml(formatDateBr(appointment.date))}</span></div>
        <div><span class="label">Horário</span><span class="value">${escapeHtml(appointment.startTime)} às ${escapeHtml(appointment.endTime)}</span></div>
        <div><span class="label">Tipo de atendimento</span><span class="value">${escapeHtml(APPOINTMENT_TYPE_LABELS[appointment.type])}</span></div>
        <div><span class="label">Profissional</span><span class="value">${escapeHtml(appointment.professionalName)}</span></div>
        ${appointment.departmentName ? `<div><span class="label">Departamento</span><span class="value">${escapeHtml(appointment.departmentName)}</span></div>` : ''}
        <div><span class="label">Situação</span><span class="value">${escapeHtml(APPOINTMENT_STATUS_LABELS[appointment.status])}</span></div>
        ${
            includeExamForecast
                ? `<div><span class="label">Previsão de entrega do exame</span><span class="value strong">${
                      appointment.examDeliveryForecastDate
                          ? escapeHtml(formatDateBr(appointment.examDeliveryForecastDate))
                          : 'A informar'
                  }</span></div>`
                : ''
        }
        ${patientContactParts.length > 0 ? `<div class="span-2"><span class="label">Documento / contato</span><span class="value">${escapeHtml(patientContactParts.join(' · '))}</span></div>` : ''}
        ${coverageLabel ? `<div class="span-2"><span class="label">Atendimento</span><span class="value">${escapeHtml(coverageLabel)}</span></div>` : ''}
        ${notes ? `<div class="span-2"><span class="label">Observações</span><span class="value value-notes">${escapeHtml(notes).replace(/\n/g, '<br />')}</span></div>` : ''}
    </div>`;
}

const BASE_PRINT_STYLES = `
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .brand-logo { display: block; height: 44px; width: auto; max-width: 190px; object-fit: contain; }
    .brand-logo-compact { height: 32px; max-width: 140px; }
    .clinic-name { font-size: 15px; font-weight: 700; line-height: 1.15; }
    .clinic-address { margin-top: 2px; font-size: 9px; color: #475569; }
    .label { display: block; font-size: 8px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #64748b; }
    .value { display: block; margin-top: 1px; font-size: 11px; line-height: 1.35; }
    .value.strong { font-weight: 700; }
    .protocol { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 700; }
    .data-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 18px; }
    .data-grid > div { min-width: 0; }
    .data-grid .span-2 { grid-column: 1 / -1; }
    .value-notes { white-space: normal; }
`;

function buildStandardReceiptHtml(input: AppointmentReceiptPrintInput): string {
    const emittedAt = input.emittedAt ?? new Date();
    const { appointment } = input;
    const protocol = buildProtocol(appointment);
    const emittedLabel = formatDateTime(emittedAt.toISOString(), { withSeconds: false });

    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Comprovante de Agendamento - ${escapeHtml(appointment.patientName)}</title>
<style>
    @page { size: A4 portrait; margin: 14mm; }
    ${BASE_PRINT_STYLES}
    body { font-size: 11px; }
    .receipt { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px 18px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
    .title-block { text-align: right; }
    .title { font-size: 17px; font-weight: 800; margin: 0; }
    .subtitle { margin: 4px 0 0; font-size: 9px; color: #475569; }
    .data-grid { gap: 10px 24px; }
    .value { font-size: 12px; }
    .footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; gap: 10px; font-size: 8.5px; color: #64748b; }
</style>
</head>
<body>
    <main class="receipt">
        <header class="header">
            ${buildBrandHeaderHtml()}
            <div class="title-block">
                <h1 class="title">Comprovante de Agendamento</h1>
                <p class="subtitle">Protocolo ${escapeHtml(protocol)}</p>
            </div>
        </header>
        ${buildAppointmentDataHtml(input)}
        <footer class="footer">
            <span>Documento emitido eletronicamente pelo sistema da clínica.</span>
            <span>Emitido em ${escapeHtml(emittedLabel)}</span>
        </footer>
    </main>
</body>
</html>`;
}

function buildClinicGuideHtml(input: AppointmentReceiptPrintInput): string {
    return `<section class="guide clinic-guide">
        <header class="guide-header">
            ${buildBrandHeaderHtml(true)}
            <div class="guide-kind">Guia da Clínica</div>
        </header>
        ${buildAppointmentDataHtml(input, { compact: true })}
        <div class="signature-area">
            <span>Assinatura do profissional / carimbo</span>
            <span class="protocol-line">Protocolo: ${escapeHtml(buildProtocol(input.appointment))}</span>
        </div>
    </section>`;
}

function buildPatientGuideHtml(input: AppointmentReceiptPrintInput): string {
    const qrSrc = escapeHtml(resolvePrintAssetUrl(avaleNosQrUrl));
    const bulletsHtml = EXAM_PATIENT_GUIDE_BULLETS.map((item) => `<li>${escapeHtml(item)}</li>`).join('');

    return `<section class="guide patient-guide">
        <header class="guide-header">
            ${buildBrandHeaderHtml(true)}
            <div class="guide-kind patient-kind">Guia do Paciente</div>
        </header>
        ${buildAppointmentDataHtml(input, { compact: true })}
        <div class="exam-info">
            <div class="review-column">
                <div class="review-title">Avale-nos</div>
                <img class="qr-code" src="${qrSrc}" alt="QR code Avale-nos" />
            </div>
            <div class="important-column">
                <div class="important-title">Informações importantes na ordem de serviço</div>
                <ul class="important-list">${bulletsHtml}</ul>
            </div>
        </div>
        <footer class="exam-footer">
            <div>${escapeHtml(EXAM_PATIENT_GUIDE_FOOTER[0])}</div>
            <div>${escapeHtml(EXAM_PATIENT_GUIDE_FOOTER[1])}</div>
        </footer>
    </section>`;
}

function buildExamGuidesHtml(input: AppointmentReceiptPrintInput): string {
    const { appointment } = input;
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Guias do Exame - ${escapeHtml(appointment.patientName)}</title>
<style>
    @page { size: A4 portrait; margin: 8mm; }
    ${BASE_PRINT_STYLES}
    html, body { height: 100%; }
    body { font-size: 9.5px; }
    .guides { display: flex; flex-direction: column; gap: 0; }
    .guide { height: 132mm; border: 1px solid #334155; border-radius: 6px; padding: 8px 11px; display: flex; flex-direction: column; break-inside: avoid; page-break-inside: avoid; overflow: hidden; }
    .guide-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 7px; }
    .guide-kind { flex-shrink: 0; border: 1px solid #0f172a; border-radius: 999px; padding: 2px 9px; font-size: 9px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
    .patient-kind { background: #f1f5f9; }
    .data-grid-compact { grid-template-columns: 1fr 1fr 1fr; gap: 5px 14px; }
    .data-grid-compact .value { font-size: 9.5px; }
    .data-grid-compact .label { font-size: 7.5px; }
    .data-grid-compact .span-2 { grid-column: 1 / -1; }
    .signature-area { margin-top: auto; padding-top: 16px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; font-size: 8px; color: #475569; }
    .signature-area > span:first-child { flex: 1; border-top: 1px solid #475569; padding-top: 3px; max-width: 60%; }
    .protocol-line { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8.5px; font-weight: 700; color: #0f172a; }
    .cut-line { height: 8mm; display: flex; align-items: center; gap: 8px; color: #64748b; font-size: 7.5px; letter-spacing: 0.06em; text-transform: uppercase; }
    .cut-line::before, .cut-line::after { content: ''; flex: 1; border-top: 1px dashed #94a3b8; }
    .exam-info { display: flex; align-items: flex-start; gap: 14px; margin-top: 8px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
    .review-column { width: 84px; flex-shrink: 0; text-align: center; }
    .review-title { font-size: 10px; font-weight: 800; margin-bottom: 5px; }
    .qr-code { display: block; width: 78px; height: 78px; margin: 0 auto; object-fit: contain; }
    .important-column { flex: 1; min-width: 0; }
    .important-title { font-size: 12px; font-weight: 800; margin-bottom: 5px; }
    .important-list { margin: 0; padding-left: 14px; font-size: 9.5px; line-height: 1.38; }
    .important-list li + li { margin-top: 3px; }
    .exam-footer { margin-top: auto; padding-top: 7px; text-align: center; font-size: 8.5px; line-height: 1.4; color: #0f172a; }
</style>
</head>
<body class="exam-guides-page">
    <main class="guides">
        ${buildClinicGuideHtml(input)}
        <div class="cut-line">Corte aqui</div>
        ${buildPatientGuideHtml(input)}
    </main>
</body>
</html>`;
}

export function buildAppointmentReceiptPrintHtml(input: AppointmentReceiptPrintInput): string {
    if (input.appointment.type === 'exam') {
        return buildExamGuidesHtml(input);
    }
    return buildStandardReceiptHtml(input);
}

export function printAppointmentReceipt(input: AppointmentReceiptPrintInput): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte à impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildAppointmentReceiptPrintHtml(input);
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
