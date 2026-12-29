import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { getBrandPrintLogoUrl } from '@/shared/config/branding';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import type {
    ApiPatient,
    ApiPatientDocument,
    AttendanceDeclarationPayload,
    CompanionDeclarationPayload,
    MedicalCertificatePayload,
    PrescriptionPayload,
} from '../types';
import { calculateAge, getPatientDisplayName } from './clinical';
import { DOCUMENT_META_BY_TYPE, MEDICAL_CERTIFICATE_PURPOSE_LABELS } from './patientDocuments';

export type PatientDocumentPrintFormat = 'a4' | 'a5';

export interface PatientDocumentPrintOptions {
    format?: PatientDocumentPrintFormat;
}

const A5_PRINT_STYLES = `
        body.print-format-a5 {
            font-size: 10px;
            line-height: 1.45;
        }
        .print-format-a5 .doc-header {
            gap: 10px;
            padding-bottom: 7px;
            margin-bottom: 10px;
        }
        .print-format-a5 .brand-logo {
            height: 34px;
            max-width: 150px;
            margin-bottom: 4px;
        }
        .print-format-a5 .clinic-name {
            font-size: 14px;
        }
        .print-format-a5 .clinic-address {
            font-size: 8.5px;
        }
        .print-format-a5 .doc-title {
            font-size: 12px;
        }
        .print-format-a5 .doc-subtitle {
            font-size: 9px;
        }
        .print-format-a5 .doc-emission {
            font-size: 8px;
        }
        .print-format-a5 .patient-box {
            padding: 7px 9px;
            margin-bottom: 11px;
        }
        .print-format-a5 .patient-name {
            font-size: 11.5px;
        }
        .print-format-a5 .patient-civil {
            font-size: 8.5px;
        }
        .print-format-a5 .patient-grid {
            font-size: 9px;
            gap: 4px 12px;
        }
        .print-format-a5 .rx-list {
            gap: 7px;
            margin-bottom: 10px;
        }
        .print-format-a5 .rx-item {
            padding: 7px 9px;
        }
        .print-format-a5 .rx-med-name {
            font-size: 11px;
        }
        .print-format-a5 .rx-qty {
            font-size: 9px;
        }
        .print-format-a5 .rx-meta {
            font-size: 9px;
        }
        .print-format-a5 .rx-posology {
            font-size: 10px;
        }
        .print-format-a5 .rx-notes {
            font-size: 9px;
        }
        .print-format-a5 .obs-box {
            padding: 7px 9px;
            margin-top: 8px;
        }
        .print-format-a5 .section-label {
            font-size: 8.5px;
        }
        .print-format-a5 .obs-text {
            font-size: 9.5px;
        }
        .print-format-a5 .signature-section {
            margin-top: 20px;
        }
        .print-format-a5 .issue-date {
            margin-bottom: 18px;
            font-size: 9.5px;
        }
        .print-format-a5 .signature-box {
            min-width: 210px;
            padding: 4px 10px 0 10px;
        }
        .print-format-a5 .signature-name {
            font-size: 10px;
        }
        .print-format-a5 .signature-council {
            font-size: 9px;
        }
        .print-format-a5 .control-grid {
            margin-top: 12px;
            gap: 7px;
        }
        .print-format-a5 .control-box {
            padding: 6px 7px;
            font-size: 8px;
        }
        .print-format-a5 .control-line {
            margin-bottom: 3px;
        }
        .print-format-a5 .doc-footer {
            margin-top: 12px;
            font-size: 8px;
        }`;

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function formatLongDatePtBr(isoOrDate: string): string {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
        ? new Date(`${isoOrDate}T12:00:00`)
        : new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) return formatDateBr(isoOrDate);
    return parsed.toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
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

function renderPatientBoxHtml(patient: ApiPatient): string {
    const displayName = getPatientDisplayName(patient);
    const hasSocialName = Boolean(patient.socialName?.trim());
    const age = calculateAge(patient.birthDate);
    const ageLabel = age !== null ? `${age} ${age === 1 ? 'ano' : 'anos'}` : '—';

    return `<section class="patient-box">
        <div class="patient-name">${escapeHtml(displayName)}</div>
        ${hasSocialName ? `<div class="patient-civil">Nome civil: ${escapeHtml(patient.fullName)}</div>` : ''}
        <div class="patient-grid">
            <span><strong>CPF:</strong> ${escapeHtml(formatCpfDisplay(patient.cpf))}</span>
            <span><strong>Nascimento:</strong> ${escapeHtml(formatDateBr(patient.birthDate))} (${escapeHtml(ageLabel)})</span>
            <span><strong>Telefone:</strong> ${escapeHtml(formatPhoneMask(patient.phone))}</span>
        </div>
    </section>`;
}

function renderHeaderHtml(
    clinicName: string,
    docTitle: string,
    document: ApiPatientDocument,
    subtitle?: string,
): string {
    const issuedLabel = formatDateTime(document.issuedAt, { withSeconds: false });
    const logoUrl = getBrandPrintLogoUrl();
    const brandLogoHtml = logoUrl
        ? `<img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(clinicName)}" />`
        : '';
    return `<header class="doc-header">
        <div>
            ${brandLogoHtml}
            <h1 class="clinic-name">${escapeHtml(clinicName)}</h1>
            <p class="clinic-address">${escapeHtml(CLINIC_ADDRESS)}</p>
            <p class="doc-title">${escapeHtml(docTitle)}</p>
            ${subtitle ? `<p class="doc-subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <div class="doc-emission">
            <div>Emitido em ${escapeHtml(issuedLabel)}</div>
            ${document.department?.name ? `<div>${escapeHtml(document.department.name)}</div>` : ''}
        </div>
    </header>`;
}

function renderSignatureHtml(document: ApiPatientDocument): string {
    return `<div class="signature-section">
        <div class="issue-date">Emitido em ${escapeHtml(formatLongDatePtBr(document.issuedAt))}</div>
        <div class="signature-box">
            <div class="signature-name">${escapeHtml(document.professional.name)}</div>
            ${document.professional.council ? `<div class="signature-council">${escapeHtml(document.professional.council)}</div>` : ''}
            <div>Assinatura e carimbo do profissional</div>
        </div>
    </div>`;
}

function renderMedicalCertificateBody(
    patient: ApiPatient,
    document: ApiPatientDocument,
    payload: MedicalCertificatePayload,
): string {
    const displayName = getPatientDisplayName(patient);
    const cpfFormatted = formatCpfDisplay(patient.cpf);
    const purposeText = MEDICAL_CERTIFICATE_PURPOSE_LABELS[payload.purpose];
    const startDateBr = formatDateBr(payload.startDate);

    const daysSentence = payload.daysOff
        ? `necessitando de afastamento de suas atividades por <strong>${payload.daysOff} (${payload.daysOff === 1 ? 'um dia' : `${payload.daysOff} dias`})</strong>, a contar de <strong>${escapeHtml(startDateBr)}</strong>`
        : `estando em acompanhamento clínico a partir de <strong>${escapeHtml(startDateBr)}</strong>`;

    const cidBlock =
        payload.includeCid && payload.cidCode
            ? `<div class="cid-box">
                <div><strong>CID-10:</strong> <span class="cid-code">${escapeHtml(payload.cidCode)}</span></div>
                <div class="cid-consent">Diagnóstico informado mediante solicitação e ciência expressa do(a) paciente ou responsável legal (Resolução CFM nº 1.658/2002).</div>
               </div>`
            : '';

    const obsBlock = payload.observations
        ? `<div class="obs-box">
                <div class="section-label">Observações clínicas</div>
                <div class="obs-text">${escapeHtml(payload.observations)}</div>
           </div>`
        : '';

    return `<main class="certificate-body">
        <p class="formal-paragraph">
            Atesto, para os devidos fins de <strong>${escapeHtml(purposeText.toLowerCase())}</strong>, que o(a) paciente
            <strong>${escapeHtml(displayName)}</strong>, inscrito(a) no CPF sob o nº <strong>${escapeHtml(cpfFormatted)}</strong>,
            foi atendido(a) nesta unidade em <strong>${escapeHtml(formatDateBr(document.issuedAt))}</strong>,
            ${daysSentence}.
        </p>
        ${cidBlock}
        ${obsBlock}
    </main>`;
}

function renderPrescriptionItemsHtml(payload: PrescriptionPayload): string {
    const itemsHtml = payload.items
        .map((item, idx) => {
            const metaParts = [
                item.dosage ? `Dosagem: ${item.dosage}` : null,
                item.route ? `Via: ${item.route}` : null,
                item.quantity ? `Quantidade: ${item.quantity}` : null,
            ].filter(Boolean);

            return `<li class="rx-item">
                <div class="rx-item-header">
                    <span class="rx-med-name">${idx + 1}. ${escapeHtml(item.medication)}</span>
                    ${item.quantity ? `<span class="rx-qty">${escapeHtml(item.quantity)}</span>` : ''}
                </div>
                <div class="rx-meta">${escapeHtml(metaParts.join(' · '))}</div>
                <div class="rx-posology"><strong>Posologia:</strong> ${escapeHtml(item.frequency)} · <strong>Duração:</strong> ${escapeHtml(item.duration)}</div>
                ${item.instructions ? `<div class="rx-notes">Orientações: ${escapeHtml(item.instructions)}</div>` : ''}
            </li>`;
        })
        .join('');

    const generalBlock = payload.generalInstructions
        ? `<div class="obs-box">
                <div class="section-label">Orientações gerais</div>
                <div class="obs-text">${escapeHtml(payload.generalInstructions)}</div>
           </div>`
        : '';

    return `<ol class="rx-list">${itemsHtml}</ol>${generalBlock}`;
}

function renderSpecialControlFooterHtml(): string {
    return `<div class="control-grid">
        <div class="control-box">
            <div class="control-title">Identificação do Comprador</div>
            <div class="control-line">Nome: _________________________________________</div>
            <div class="control-line">RG / Órgão Emissor: _____________________________</div>
            <div class="control-line">Endereço: ______________________________________</div>
            <div class="control-line">Telefone: ______________________________________</div>
        </div>
        <div class="control-box">
            <div class="control-title">Identificação do Fornecedor</div>
            <div class="control-line">Farmácia / Estabelecimento: ______________________</div>
            <div class="control-line">Farmacêutico(a) / CRF: __________________________</div>
            <div class="control-line">Data da dispensação: ____/____/________</div>
            <div class="control-line">Assinatura: ____________________________________</div>
        </div>
    </div>`;
}

function renderAttendanceDeclarationBody(
    patient: ApiPatient,
    payload: AttendanceDeclarationPayload,
): string {
    const displayName = getPatientDisplayName(patient);
    const cpfFormatted = formatCpfDisplay(patient.cpf);
    const dateBr = formatDateBr(payload.attendanceDate);

    const reasonText = payload.reason ? ` para <strong>${escapeHtml(payload.reason)}</strong>` : '';

    const obsBlock = payload.observations
        ? `<div class="obs-box">
                <div class="section-label">Observações</div>
                <div class="obs-text">${escapeHtml(payload.observations)}</div>
           </div>`
        : '';

    return `<main class="certificate-body">
        <p class="formal-paragraph">
            Declaramos, para os devidos fins, que o(a) paciente <strong>${escapeHtml(displayName)}</strong>,
            inscrito(a) no CPF sob o nº <strong>${escapeHtml(cpfFormatted)}</strong>, compareceu a esta unidade de saúde
            no dia <strong>${escapeHtml(dateBr)}</strong>, no período das <strong>${escapeHtml(payload.arrivalTime)}</strong>
            às <strong>${escapeHtml(payload.departureTime)}</strong>${reasonText}.
        </p>
        ${obsBlock}
    </main>`;
}

function renderCompanionDeclarationBody(
    patient: ApiPatient,
    payload: CompanionDeclarationPayload,
): string {
    const patientName = getPatientDisplayName(patient);
    const patientCpf = formatCpfDisplay(patient.cpf);
    const dateBr = formatDateBr(payload.attendanceDate);
    const companionCpfText = payload.companionCpf
        ? `, inscrito(a) no CPF sob o nº <strong>${escapeHtml(formatCpfDisplay(payload.companionCpf))}</strong>`
        : '';
    const relationshipText = payload.companionRelationship
        ? ` (${escapeHtml(payload.companionRelationship)})`
        : '';

    const obsBlock = payload.observations
        ? `<div class="obs-box">
                <div class="section-label">Observações</div>
                <div class="obs-text">${escapeHtml(payload.observations)}</div>
           </div>`
        : '';

    return `<main class="certificate-body">
        <p class="formal-paragraph">
            Declaramos, para os devidos fins, que <strong>${escapeHtml(payload.companionName)}</strong>${companionCpfText}${relationshipText}
            esteve presente nesta unidade de saúde acompanhando o(a) paciente <strong>${escapeHtml(patientName)}</strong>
            (CPF ${escapeHtml(patientCpf)}), no dia <strong>${escapeHtml(dateBr)}</strong>, no período das
            <strong>${escapeHtml(payload.arrivalTime)}</strong> às <strong>${escapeHtml(payload.departureTime)}</strong>.
        </p>
        ${obsBlock}
    </main>`;
}

export function buildPatientDocumentPrintHtml(
    patient: ApiPatient,
    document: ApiPatientDocument,
    options: PatientDocumentPrintOptions = {},
): string {
    const clinicName = CLINIC_NAME;
    const meta = DOCUMENT_META_BY_TYPE[document.type];
    const displayName = getPatientDisplayName(patient);
    const format: PatientDocumentPrintFormat = options.format === 'a5' ? 'a5' : 'a4';
    const pageRule =
        format === 'a5'
            ? `size: A5 portrait;
            margin: 10mm 10mm 12mm 10mm;`
            : `size: A4 portrait;
            margin: 14mm 14mm 16mm 14mm;`;

    let mainContentHtml: string;
    if (document.type === 'prescription') {
        const payload = document.payload as PrescriptionPayload;
        const isSpecial = payload.prescriptionKind === 'special_control';
        if (isSpecial) {
            const via1 = `<section class="via-sheet">
                ${renderHeaderHtml(clinicName, 'Receituário de Controle Especial', document, '1ª Via — Retenção da Farmácia')}
                ${renderPatientBoxHtml(patient)}
                <main>${renderPrescriptionItemsHtml(payload)}</main>
                ${renderSignatureHtml(document)}
                ${renderSpecialControlFooterHtml()}
            </section>`;
            const via2 = `<section class="via-sheet page-break">
                ${renderHeaderHtml(clinicName, 'Receituário de Controle Especial', document, '2ª Via — Orientação ao Paciente')}
                ${renderPatientBoxHtml(patient)}
                <main>${renderPrescriptionItemsHtml(payload)}</main>
                ${renderSignatureHtml(document)}
            </section>`;
            mainContentHtml = `${via1}${via2}`;
        } else {
            mainContentHtml = `${renderHeaderHtml(clinicName, 'Receituário', document, document.title)}
                ${renderPatientBoxHtml(patient)}
                <main>${renderPrescriptionItemsHtml(payload)}</main>
                ${renderSignatureHtml(document)}`;
        }
    } else if (document.type === 'medical_certificate') {
        mainContentHtml = `${renderHeaderHtml(clinicName, 'Atestado Médico', document, document.title)}
            ${renderPatientBoxHtml(patient)}
            ${renderMedicalCertificateBody(patient, document, document.payload as MedicalCertificatePayload)}
            ${renderSignatureHtml(document)}`;
    } else if (document.type === 'attendance_declaration') {
        mainContentHtml = `${renderHeaderHtml(clinicName, 'Declaração de Comparecimento', document)}
            ${renderPatientBoxHtml(patient)}
            ${renderAttendanceDeclarationBody(patient, document.payload as AttendanceDeclarationPayload)}
            ${renderSignatureHtml(document)}`;
    } else {
        mainContentHtml = `${renderHeaderHtml(clinicName, 'Declaração de Acompanhamento', document)}
            ${renderPatientBoxHtml(patient)}
            ${renderCompanionDeclarationBody(patient, document.payload as CompanionDeclarationPayload)}
            ${renderSignatureHtml(document)}`;
    }

    return `<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(meta.singularLabel)} — ${escapeHtml(displayName)}</title>
    <style>
        @page {
            ${pageRule}
        }
        * {
            box-sizing: border-box;
        }
        body {
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
            color: #0f172a;
            font-size: 11.5px;
            line-height: 1.55;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .page-break {
            page-break-before: always;
            break-before: page;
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
        .brand-logo {
            display: block;
            height: 46px;
            width: auto;
            max-width: 210px;
            object-fit: contain;
            margin: 0 0 6px 0;
        }
        .clinic-name {
            font-size: 17px;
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
            font-size: 14px;
            font-weight: 700;
            color: #1e293b;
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
            padding: 10px 12px;
            margin-bottom: 18px;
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
        .certificate-body {
            padding: 6px 4px;
        }
        .formal-paragraph {
            font-size: 12.5px;
            line-height: 1.75;
            text-align: justify;
            color: #0f172a;
            margin: 0 0 18px 0;
        }
        .cid-box {
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            border-radius: 6px;
            padding: 9px 12px;
            margin-bottom: 14px;
            font-size: 11px;
        }
        .cid-code {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-weight: 700;
        }
        .cid-consent {
            margin-top: 3px;
            font-size: 9.5px;
            color: #475569;
        }
        .section-label {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #475569;
            margin-bottom: 4px;
        }
        .obs-box {
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 9px 12px;
            margin-top: 12px;
            background: #ffffff;
            break-inside: avoid;
        }
        .obs-text {
            font-size: 11px;
            white-space: pre-wrap;
            word-break: break-word;
            color: #1e293b;
        }
        .rx-list {
            margin: 0 0 14px 0;
            padding: 0;
            list-style: none;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .rx-item {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 9px 12px;
            break-inside: avoid;
        }
        .rx-item-header {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            gap: 12px;
            margin-bottom: 3px;
        }
        .rx-med-name {
            font-size: 12.5px;
            font-weight: 700;
            color: #0f172a;
        }
        .rx-qty {
            font-size: 10.5px;
            font-weight: 600;
            color: #334155;
            white-space: nowrap;
        }
        .rx-meta {
            font-size: 10.5px;
            color: #475569;
            margin-bottom: 3px;
        }
        .rx-posology {
            font-size: 11.5px;
            color: #0f172a;
        }
        .rx-notes {
            margin-top: 4px;
            font-size: 10.5px;
            color: #334155;
            font-style: italic;
        }
        .signature-section {
            margin-top: 34px;
            break-inside: avoid;
        }
        .issue-date {
            margin-bottom: 28px;
            font-size: 11px;
            color: #334155;
        }
        .signature-box {
            margin-left: auto;
            min-width: 280px;
            max-width: 100%;
            width: fit-content;
            text-align: center;
            border-top: 1px solid #334155;
            padding: 6px 14px 0 14px;
            font-size: 10px;
            line-height: 1.45;
            color: #334155;
        }
        .signature-name {
            font-weight: 700;
            font-size: 11px;
            color: #0f172a;
        }
        .signature-council {
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-size: 10px;
            line-height: 1.4;
            color: #334155;
            margin-top: 2px;
            white-space: normal;
            overflow-wrap: anywhere;
        }
        .control-grid {
            margin-top: 22px;
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            break-inside: avoid;
        }
        .control-box {
            border: 1px solid #94a3b8;
            border-radius: 5px;
            padding: 8px 10px;
            font-size: 9.5px;
        }
        .control-title {
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            margin-bottom: 6px;
            color: #0f172a;
        }
        .control-line {
            margin-bottom: 5px;
            color: #334155;
            white-space: nowrap;
            overflow: hidden;
        }
        .doc-footer {
            margin-top: 22px;
            padding-top: 6px;
            border-top: 1px solid #e2e8f0;
            font-size: 9px;
            color: #64748b;
            display: flex;
            justify-content: space-between;
            gap: 12px;
        }
        ${format === 'a5' ? A5_PRINT_STYLES : ''}
    </style>
</head>
<body class="print-format-${format}">
    ${mainContentHtml}
    <footer class="doc-footer">
        <span>Documento clínico confidencial — sigilo profissional e LGPD (Lei nº 13.709/2018).</span>
        <span>${escapeHtml(meta.singularLabel)}</span>
    </footer>
</body>
</html>`;
}

export function printPatientDocument(
    patient: ApiPatient,
    patientDocument: ApiPatientDocument,
    options: PatientDocumentPrintOptions = {},
): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte a impressão.'));
            return;
        }
        cleanupPrintIframe();
        const html = buildPatientDocumentPrintHtml(patient, patientDocument, options);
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
