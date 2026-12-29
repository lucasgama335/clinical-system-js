import { env } from '@/env';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { PatientDocumentItem } from '@/modules/patients/documents/patient-documents.types';
import type { PatientClinicalEvolutionView } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.types';
import PDFDocument from 'pdfkit';

const PAGE_MARGIN = 48;
const TIME_ZONE = 'America/Sao_Paulo';
const COLOR_TEXT = '#0f172a';
const COLOR_MUTED = '#475569';
const COLOR_BORDER = '#cbd5e1';

export interface PdfSignatureLine {
    name: string;
    detail: string | null;
    caption: string;
}

export interface EvolutionPdfInput {
    patient: Patient;
    evolution: PatientClinicalEvolutionView;
    signatures: PdfSignatureLine[];
}

export interface DocumentPdfInput {
    patient: Patient;
    document: PatientDocumentItem;
    signatures: PdfSignatureLine[];
}

function formatDate(value: string | Date, options?: Intl.DateTimeFormatOptions): string {
    const date = value instanceof Date ? value : /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, ...options }).format(date);
}

function formatDateTime(value: Date | string): string {
    return formatDate(value, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatCpf(value: string): string {
    const digits = value.replace(/\D/g, '');
    if (digits.length !== 11) return value;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function formatPhone(value: string): string {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    return value;
}

function patientDisplayName(patient: Patient): string {
    return patient.socialName?.trim() || patient.fullName;
}

const CONSULTATION_LABELS: Record<string, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno Autorizado',
};

const MEDICAL_CERTIFICATE_PURPOSE_LABELS: Record<string, string> = {
    work_leave: 'Afastamento de atividades laborais',
    school_leave: 'Afastamento de atividades escolares',
    physical_activity: 'Dispensa de atividades físicas',
    other: 'Outros fins clínicos',
};

function createDocument(title: string, subject: string): PDFKit.PDFDocument {
    const doc = new PDFDocument({
        size: 'A4',
        margins: { top: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN },
        info: { Title: title, Author: env.CLINIC_NAME, Subject: subject, Creator: env.CLINIC_NAME },
    });
    return doc;
}

function applyContentFont(doc: PDFKit.PDFDocument): void {
    doc.font('Helvetica').fontSize(11).fillColor(COLOR_TEXT);
}

function addHeader(doc: PDFKit.PDFDocument, title: string, subtitle?: string): void {
    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    doc.font('Helvetica-Bold').fontSize(15).fillColor(COLOR_TEXT).text(env.CLINIC_NAME, { width: contentWidth });
    doc.moveDown(0.15);
    doc.font('Helvetica-Bold').fontSize(12).text(title, { width: contentWidth });
    if (subtitle) {
        doc.font('Helvetica').fontSize(9).fillColor(COLOR_MUTED).text(subtitle, { width: contentWidth });
    }
    doc.moveDown(0.5);
    const y = doc.y;
    doc.moveTo(doc.page.margins.left, y)
        .lineTo(doc.page.width - doc.page.margins.right, y)
        .lineWidth(0.8)
        .strokeColor(COLOR_BORDER)
        .stroke();
    doc.moveDown(0.75);
    applyContentFont(doc);
}

function addPatientBox(doc: PDFKit.PDFDocument, patient: Patient): void {
    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const top = doc.y;
    const lines = [
        patientDisplayName(patient),
        ...(patient.socialName?.trim() ? [`Nome civil: ${patient.fullName}`] : []),
        `CPF: ${formatCpf(patient.cpf)}  •  Nascimento: ${formatDate(patient.birthDate)}  •  Telefone: ${formatPhone(patient.phone)}`,
    ];
    const boxHeight = 18 + lines.length * 15;
    doc.save();
    doc.roundedRect(left, top, width, boxHeight, 5).fillAndStroke('#f8fafc', COLOR_BORDER);
    doc.restore();
    let textY = top + 8;
    doc.font('Helvetica-Bold')
        .fontSize(11)
        .fillColor(COLOR_TEXT)
        .text(lines[0], left + 10, textY, { width: width - 20 });
    textY += 15;
    for (const line of lines.slice(1)) {
        doc.font('Helvetica')
            .fontSize(9)
            .fillColor(COLOR_MUTED)
            .text(line, left + 10, textY, { width: width - 20 });
        textY += 15;
    }
    doc.y = top + boxHeight + 12;
    applyContentFont(doc);
}

function addSection(doc: PDFKit.PDFDocument, title: string, body: string): void {
    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR_TEXT).text(title, { width: contentWidth });
    doc.moveDown(0.15);
    doc.font('Helvetica')
        .fontSize(10)
        .fillColor(COLOR_TEXT)
        .text(body || '—', { width: contentWidth, align: 'left' });
    doc.moveDown(0.65);
}

function formatVitalSigns(vitalSigns: PatientClinicalEvolutionView['vitalSigns']): string | null {
    if (!vitalSigns) return null;
    const parts: string[] = [];
    if (vitalSigns.systolicBp != null || vitalSigns.diastolicBp != null) parts.push(`PA ${vitalSigns.systolicBp ?? '—'}/${vitalSigns.diastolicBp ?? '—'} mmHg`);
    if (vitalSigns.heartRate != null) parts.push(`FC ${vitalSigns.heartRate} bpm`);
    if (vitalSigns.respiratoryRate != null) parts.push(`FR ${vitalSigns.respiratoryRate} irpm`);
    if (vitalSigns.temperatureCelsius != null) parts.push(`Temp. ${vitalSigns.temperatureCelsius} °C`);
    if (vitalSigns.oxygenSaturation != null) parts.push(`SpO₂ ${vitalSigns.oxygenSaturation}%`);
    if (vitalSigns.weightKg != null) parts.push(`Peso ${vitalSigns.weightKg} kg`);
    if (vitalSigns.heightCm != null) parts.push(`Altura ${vitalSigns.heightCm} cm`);
    if (vitalSigns.capillaryGlucoseMgDl != null) parts.push(`Glicemia capilar ${vitalSigns.capillaryGlucoseMgDl} mg/dL`);
    return parts.length > 0 ? parts.join('  •  ') : null;
}

function addSignatureLines(doc: PDFKit.PDFDocument, signatures: PdfSignatureLine[]): void {
    if (signatures.length === 0) return;
    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const left = doc.page.margins.left;
    const gap = 24;
    const columns = Math.min(signatures.length, 2);
    const columnWidth = (contentWidth - gap * (columns - 1)) / columns;
    const rowHeight = 82;
    const rows = Math.ceil(signatures.length / columns);
    const needed = rows * rowHeight + 18;

    if (doc.y + needed > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
    }
    doc.moveDown(1.2);
    const startTop = doc.y;

    signatures.forEach((signature, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = left + column * (columnWidth + gap);
        const top = startTop + row * rowHeight;
        doc.moveTo(x, top + 34)
            .lineTo(x + columnWidth, top + 34)
            .lineWidth(0.8)
            .strokeColor(COLOR_MUTED)
            .stroke();
        doc.font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor(COLOR_TEXT)
            .text(signature.name, x, top + 40, { width: columnWidth, align: 'center' });
        if (signature.detail) {
            doc.font('Helvetica')
                .fontSize(8)
                .fillColor(COLOR_MUTED)
                .text(signature.detail, x, top + 53, { width: columnWidth, align: 'center' });
        }
        doc.font('Helvetica')
            .fontSize(8)
            .fillColor(COLOR_MUTED)
            .text(signature.caption, x, top + 64, { width: columnWidth, align: 'center' });
    });

    doc.y = startTop + rows * rowHeight + 6;
}

export function renderPatientDocumentPdf(input: DocumentPdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const { patient, document, signatures } = input;
            const payload = document.payload;
            const title =
                document.type === 'prescription'
                    ? 'Receituário'
                    : document.type === 'attendance_declaration'
                      ? 'Declaração de Comparecimento'
                      : document.type === 'companion_declaration'
                        ? 'Declaração de Acompanhamento'
                        : 'Atestado Médico';
            const doc = createDocument(document.title, title);

            const chunks: Buffer[] = [];
            doc.on('data', (chunk: Buffer) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            addHeader(doc, title, `Emitido em ${formatDateTime(document.issuedAt)}${document.department?.name ? ` • ${document.department.name}` : ''}`);
            addPatientBox(doc, patient);

            if (document.type === 'medical_certificate' && 'purpose' in payload) {
                const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
                const purposeText = MEDICAL_CERTIFICATE_PURPOSE_LABELS[payload.purpose] ?? payload.purpose;
                const startDate = formatDate(payload.startDate, { day: '2-digit', month: '2-digit', year: 'numeric' });
                const issuedDate = formatDate(document.issuedAt, { day: '2-digit', month: '2-digit', year: 'numeric' });
                const daysSentence = payload.daysOff
                    ? `necessitando de afastamento de suas atividades por ${payload.daysOff} (${payload.daysOff === 1 ? 'um dia' : `${payload.daysOff} dias`}), a contar de ${startDate}`
                    : `estando em acompanhamento clínico a partir de ${startDate}`;
                doc.font('Helvetica')
                    .fontSize(11)
                    .fillColor(COLOR_TEXT)
                    .text(
                        `Atesto, para os devidos fins de ${purposeText.toLowerCase()}, que o(a) paciente ${patientDisplayName(patient)}, inscrito(a) no CPF sob o nº ${formatCpf(patient.cpf)}, foi atendido(a) nesta unidade em ${issuedDate}, ${daysSentence}.`,
                        { width: contentWidth, align: 'justify' },
                    );
                doc.moveDown(0.8);
                if (payload.includeCid && payload.cidCode) {
                    addSection(
                        doc,
                        `CID-10: ${payload.cidCode}`,
                        'Diagnóstico informado mediante solicitação e ciência expressa do(a) paciente ou responsável legal (Resolução CFM nº 1.658/2002).',
                    );
                }
                if (payload.observations) {
                    addSection(doc, 'Observações clínicas', payload.observations);
                }
            } else if (document.type === 'prescription' && 'items' in payload) {
                doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR_TEXT).text(document.title);
                doc.moveDown(0.5);
                payload.items.forEach((item, index) => {
                    addSection(
                        doc,
                        `${index + 1}. ${item.medication} — ${item.dosage}${item.route ? ` (${item.route})` : ''}`,
                        [
                            `Posologia: ${item.frequency} • Duração: ${item.duration}${item.quantity ? ` • Quantidade: ${item.quantity}` : ''}`,
                            item.instructions ? `Orientações: ${item.instructions}` : null,
                        ]
                            .filter(Boolean)
                            .join('\n'),
                    );
                });
                if (payload.generalInstructions) {
                    addSection(doc, 'Orientações gerais', payload.generalInstructions);
                }
            } else if (document.type === 'attendance_declaration' && 'reason' in payload) {
                addSection(
                    doc,
                    'Declaração de Comparecimento',
                    `Declaramos, para os devidos fins, que o(a) paciente ${patientDisplayName(patient)} compareceu a esta clínica em ${formatDate(payload.attendanceDate)}, das ${payload.arrivalTime} às ${payload.departureTime}${payload.reason ? `, para ${payload.reason}` : ''}.`,
                );
                if (payload.observations) addSection(doc, 'Observações', payload.observations);
            } else if (document.type === 'companion_declaration' && 'companionName' in payload) {
                addSection(
                    doc,
                    'Declaração de Acompanhamento',
                    `Declaramos, para os devidos fins, que o(a) paciente ${patientDisplayName(patient)} esteve acompanhado(a) por ${payload.companionName}${payload.companionRelationship ? ` (${payload.companionRelationship})` : ''}${payload.companionCpf ? `, CPF ${formatCpf(payload.companionCpf)}` : ''}, em ${formatDate(payload.attendanceDate)}, das ${payload.arrivalTime} às ${payload.departureTime}.`,
                );
                if (payload.observations) addSection(doc, 'Observações', payload.observations);
            } else {
                addSection(doc, title, document.title);
            }

            doc.moveDown(0.5);
            doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR_TEXT).text(document.professional.name);
            if (document.professional.council) {
                doc.font('Helvetica').fontSize(9).fillColor(COLOR_MUTED).text(document.professional.council);
            }
            addSignatureLines(doc, signatures);
            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

export function renderClinicalEvolutionPdf(input: EvolutionPdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const { patient, evolution, signatures } = input;
            const doc = createDocument('Evolução Clínica (SOAP)', `Evolução de ${patientDisplayName(patient)}`);
            const chunks: Buffer[] = [];
            doc.on('data', (chunk: Buffer) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            const typeLabel = CONSULTATION_LABELS[evolution.consultationType] ?? evolution.consultationType;
            addHeader(
                doc,
                'Evolução Clínica (SOAP)',
                `${typeLabel} • ${formatDateTime(evolution.occurredAt)}${evolution.department?.name ? ` • ${evolution.department.name}` : ''}`,
            );
            addPatientBox(doc, patient);

            const authorName = evolution.author?.name ?? 'Profissional da equipe';
            addSection(doc, 'Profissional responsável', authorName);
            if (evolution.chiefComplaint) addSection(doc, 'Queixa principal', evolution.chiefComplaint);
            const vitalSignsText = formatVitalSigns(evolution.vitalSigns);
            if (vitalSignsText) addSection(doc, 'Sinais vitais e antropometria', vitalSignsText);
            if (evolution.diagnoses.length > 0) {
                addSection(
                    doc,
                    'Diagnósticos (CID-10)',
                    evolution.diagnoses.map((diagnosis) => `${diagnosis.code} — ${diagnosis.description}${diagnosis.isPrimary ? ' (principal)' : ''}`).join('\n'),
                );
            }
            addSection(doc, 'S — Subjetivo', evolution.subjective);
            if (evolution.objective) addSection(doc, 'O — Objetivo / Exame físico', evolution.objective);
            addSection(doc, 'A — Avaliação / Hipóteses', evolution.assessment);
            addSection(doc, 'P — Plano / Conduta', evolution.plan);

            addSignatureLines(doc, signatures);
            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}
