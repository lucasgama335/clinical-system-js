import { getSystemLogoPng } from '@/common/branding/system-logo';
import type { BudgetContractSnapshotJson, BudgetRichTextDocumentJson, BudgetRichTextNodeJson, BudgetRichTextMarkJson } from '@/database/schema';
import { env } from '@/env';
import {
    applyContractVariables,
    buildContractVariables,
    collectRichTextPlainText,
    formatBrl,
    formatCpf,
    formatDateBr,
} from '../patient-budgets.domain';
import PDFDocument from 'pdfkit';

const PAGE_MARGIN = 48;
const COLOR_TEXT = '#0f172a';
const COLOR_MUTED = '#475569';
const COLOR_BORDER = '#cbd5e1';

export interface BudgetContractPdfSignatureLine {
    name: string;
    detail: string | null;
    caption: string;
}

export interface BudgetContractPdfInput {
    title: string;
    content: BudgetRichTextDocumentJson;
    snapshot: BudgetContractSnapshotJson;
    signatures: BudgetContractPdfSignatureLine[];
}

interface InlineRun {
    text: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
}

function pickFont(bold: boolean, italic: boolean): string {
    if (bold && italic) return 'Helvetica-BoldOblique';
    if (bold) return 'Helvetica-Bold';
    if (italic) return 'Helvetica-Oblique';
    return 'Helvetica';
}

function collectRuns(
    nodes: readonly BudgetRichTextNodeJson[] | undefined,
    variables: Record<string, string>,
    inheritedMarks: BudgetRichTextMarkJson['type'][] = [],
): InlineRun[] {
    if (!nodes) return [];
    const runs: InlineRun[] = [];
    for (const node of nodes) {
        if (node.type === 'text' && typeof node.text === 'string') {
            const marks = new Set([...inheritedMarks, ...(node.marks ?? []).map((mark) => mark.type)]);
            runs.push({
                text: applyContractVariables(node.text, variables),
                bold: marks.has('bold'),
                italic: marks.has('italic'),
                underline: marks.has('underline'),
            });
        } else if (node.type === 'hardBreak') {
            runs.push({ text: '\n', bold: false, italic: false, underline: false });
        } else if (Array.isArray(node.content)) {
            const marks = [...inheritedMarks, ...(node.marks ?? []).map((mark) => mark.type)];
            runs.push(...collectRuns(node.content, variables, marks));
        }
    }
    return runs;
}

function renderInlineParagraph(
    doc: PDFKit.PDFDocument,
    runs: readonly InlineRun[],
    options: { fontSize: number; width: number; indent?: number; prefix?: string; color?: string; spaceAfter?: number },
): void {
    const left = doc.page.margins.left + (options.indent ?? 0);
    const width = options.width - (options.indent ?? 0);
    if (runs.length === 0) {
        doc.x = left;
        doc.moveDown(0.4);
        return;
    }
    const effectiveRuns = options.prefix ? [{ ...runs[0], text: `${options.prefix}${runs[0].text}` }, ...runs.slice(1)] : runs;
    doc.x = left;
    effectiveRuns.forEach((run, index) => {
        const isLast = index === effectiveRuns.length - 1;
        doc.font(pickFont(run.bold, run.italic))
            .fontSize(options.fontSize)
            .fillColor(options.color ?? COLOR_TEXT);
        if (index === 0) {
            doc.text(run.text, left, doc.y, {
                width,
                align: 'left',
                continued: !isLast,
                underline: run.underline,
            });
        } else {
            doc.text(run.text, {
                width,
                align: 'left',
                continued: !isLast,
                underline: run.underline,
            });
        }
    });
    doc.x = doc.page.margins.left;
    doc.moveDown(options.spaceAfter ?? 0.45);
}

function renderList(
    doc: PDFKit.PDFDocument,
    node: BudgetRichTextNodeJson,
    variables: Record<string, string>,
    width: number,
    depth: number,
): void {
    const ordered = node.type === 'orderedList';
    const items = node.content ?? [];
    let index = 1;
    for (const item of items) {
        const children = item.content ?? [];
        let renderedFirst = false;
        for (const child of children) {
            if (child.type === 'paragraph') {
                const runs = collectRuns(child.content, variables);
                const prefix = renderedFirst ? '' : ordered ? `${index}. ` : '• ';
                renderInlineParagraph(doc, runs, {
                    fontSize: 10.5,
                    width,
                    indent: 14 + depth * 16,
                    prefix,
                    spaceAfter: 0.25,
                });
                renderedFirst = true;
            } else if (child.type === 'bulletList' || child.type === 'orderedList') {
                renderList(doc, child, variables, width, depth + 1);
            } else {
                renderBlockNode(doc, child, variables, width, depth + 1, true);
                renderedFirst = true;
            }
        }
        index += 1;
    }
    doc.moveDown(0.25);
}

function renderBlockNode(
    doc: PDFKit.PDFDocument,
    node: BudgetRichTextNodeJson,
    variables: Record<string, string>,
    width: number,
    depth = 0,
    insideList = false,
): void {
    switch (node.type) {
        case 'heading': {
            const level = typeof node.attrs?.level === 'number' ? node.attrs.level : 2;
            const fontSize = level <= 1 ? 14 : level === 2 ? 12.5 : 11.5;
            const runs = collectRuns(node.content, variables).map((run) => ({ ...run, bold: true }));
            doc.moveDown(0.35);
            renderInlineParagraph(doc, runs, { fontSize, width, spaceAfter: 0.35 });
            break;
        }
        case 'paragraph': {
            const runs = collectRuns(node.content, variables);
            renderInlineParagraph(doc, runs, { fontSize: 10.5, width, spaceAfter: insideList ? 0.25 : 0.45 });
            break;
        }
        case 'bulletList':
        case 'orderedList':
            renderList(doc, node, variables, width, depth);
            break;
        case 'blockquote': {
            const children = node.content ?? [];
            for (const child of children) {
                if (child.type === 'paragraph') {
                    const runs = collectRuns(child.content, variables);
                    renderInlineParagraph(doc, runs, { fontSize: 10, width, indent: 18, color: COLOR_MUTED, spaceAfter: 0.3 });
                } else {
                    renderBlockNode(doc, child, variables, width, depth + 1);
                }
            }
            break;
        }
        case 'hardBreak':
            doc.moveDown(0.25);
            break;
        case 'text': {
            const runs = collectRuns([node], variables);
            renderInlineParagraph(doc, runs, { fontSize: 10.5, width, spaceAfter: 0.4 });
            break;
        }
        default:
            if (Array.isArray(node.content)) {
                for (const child of node.content) {
                    renderBlockNode(doc, child, variables, width, depth, insideList);
                }
            }
            break;
    }
}

function addHeader(doc: PDFKit.PDFDocument, title: string, snapshot: BudgetContractSnapshotJson): void {
    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;
    const clinicName = snapshot.clinic.name.trim() || env.CLINIC_NAME;
    const logo = getSystemLogoPng();
    if (logo) {
        const logoHeight = 40;
        doc.image(logo, left, doc.y, { fit: [contentWidth, logoHeight], align: 'center' });
        doc.y += logoHeight + 10;
    }
    doc.font('Helvetica-Bold').fontSize(14).fillColor(COLOR_TEXT).text(clinicName, left, doc.y, { width: contentWidth, align: 'center' });
    doc.moveDown(0.55);
    doc.font('Helvetica-Bold').fontSize(14).fillColor(COLOR_TEXT).text(title, left, doc.y, { width: contentWidth });
    doc.moveDown(0.85);
}

function addContinuationHeader(doc: PDFKit.PDFDocument, title: string, clinicName: string): void {
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const width = right - left;
    const top = 24;
    const clinicWidth = Math.max(120, width - 74);
    const displayTitle = `${clinicName} — ${title}`;
    doc.font('Helvetica')
        .fontSize(8)
        .fillColor(COLOR_MUTED)
        .text(displayTitle, left, top, { width: clinicWidth, lineBreak: false, ellipsis: true });
    doc.font('Helvetica')
        .fontSize(8)
        .fillColor(COLOR_MUTED)
        .text('Continuação', right - 70, top, { width: 70, align: 'right', lineBreak: false });
    doc.moveTo(left, top + 14)
        .lineTo(right, top + 14)
        .lineWidth(0.5)
        .strokeColor(COLOR_BORDER)
        .stroke();
    doc.x = left;
    doc.y = doc.page.margins.top;
    doc.fillColor(COLOR_TEXT);
}

function addBudgetSummary(doc: PDFKit.PDFDocument, snapshot: BudgetContractSnapshotJson): void {
    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;
    if (doc.y + 120 > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
    }
    doc.moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR_TEXT).text('Resumo do orçamento', left, doc.y, { width: contentWidth });
    doc.moveDown(0.25);

    const budget = snapshot.budget;
    doc.font('Helvetica')
        .fontSize(9.5)
        .fillColor(COLOR_TEXT)
        .text(`Orçamento nº ${budget.number} — ${budget.description}`, left, doc.y, { width: contentWidth });
    doc.fontSize(8.5)
        .fillColor(COLOR_MUTED)
        .text(
            `Data: ${formatDateBr(budget.issueDate)}${budget.dueDate ? ` • Vencimento: ${formatDateBr(budget.dueDate)}` : ''}`,
            left,
            doc.y,
            { width: contentWidth },
        );
    doc.moveDown(0.45);

    for (const treatment of budget.treatments) {
        const regions = treatment.regionsLabel && treatment.regionsLabel !== '—' ? ` • ${treatment.regionsLabel}` : '';
        doc.font('Helvetica')
            .fontSize(9.5)
            .fillColor(COLOR_TEXT)
            .text(`${treatment.serviceName}${regions} — ${treatment.professionalName} — ${formatBrl(treatment.totalPriceCents)}`, left + 6, doc.y, {
                width: contentWidth - 6,
            });
        doc.moveDown(0.15);
    }
    doc.moveDown(0.35);
    doc.font('Helvetica').fontSize(9.5).fillColor(COLOR_TEXT).text(`Subtotal: ${formatBrl(budget.subtotalCents)}`, left, doc.y, { width: contentWidth, align: 'right' });
    if (budget.discountCents > 0) {
        doc.text(`Desconto: -${formatBrl(budget.discountCents)}`, left, doc.y, { width: contentWidth, align: 'right' });
    }
    doc.font('Helvetica-Bold').fontSize(11).text(`Total: ${formatBrl(budget.totalCents)}`, left, doc.y, { width: contentWidth, align: 'right' });
    doc.moveDown(0.8);
}

function addSignatureLines(doc: PDFKit.PDFDocument, signatures: readonly BudgetContractPdfSignatureLine[]): void {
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
    doc.moveDown(0.8);
    const startTop = doc.y;
    signatures.forEach((signature, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = left + column * (columnWidth + gap);
        const top = startTop + row * rowHeight;
        doc.moveTo(x, top + 34).lineTo(x + columnWidth, top + 34).lineWidth(0.8).strokeColor(COLOR_MUTED).stroke();
        doc.font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor(COLOR_TEXT)
            .text(signature.name || 'Não informado', x, top + 40, { width: columnWidth, align: 'center' });
        if (signature.detail) {
            doc.font('Helvetica').fontSize(8).fillColor(COLOR_MUTED).text(signature.detail, x, top + 53, { width: columnWidth, align: 'center' });
        }
        doc.font('Helvetica').fontSize(8).fillColor(COLOR_MUTED).text(signature.caption, x, top + 64, { width: columnWidth, align: 'center' });
    });
    doc.y = startTop + rows * rowHeight + 6;
}

export function renderBudgetContractPdf(input: BudgetContractPdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN },
                info: { Title: input.title, Author: input.snapshot.clinic.name || env.CLINIC_NAME, Subject: `Contrato do orçamento ${input.snapshot.budget.number}`, Creator: env.CLINIC_NAME },
            });
            const chunks: Buffer[] = [];
            doc.on('data', (chunk: Buffer) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
            const variables = buildContractVariables(input.snapshot);
            const clinicName = input.snapshot.clinic.name.trim() || env.CLINIC_NAME;
            doc.on('pageAdded', () => {
                addContinuationHeader(doc, input.title, clinicName);
            });
            addHeader(doc, input.title, input.snapshot);

            const blocks = input.content.content ?? [];
            if (blocks.length === 0) {
                doc.font('Helvetica').fontSize(10.5).fillColor(COLOR_TEXT).text('(Conteúdo do contrato não informado.)', { width: contentWidth });
            } else {
                for (const node of blocks) {
                    renderBlockNode(doc, node, variables, contentWidth);
                }
            }

            const templateText = collectRichTextPlainText(input.content);
            const embedsBudgetSummary =
                templateText.includes('%orcamento-tratamentos%') &&
                templateText.includes('%orcamento-total%');
            if (!embedsBudgetSummary) {
                addBudgetSummary(doc, input.snapshot);
            }
            addSignatureLines(doc, input.signatures);
            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

export function buildDefaultContractSignatures(
    snapshot: BudgetContractSnapshotJson,
    allowPatientSignature: boolean,
    allowProfessionalSignature: boolean,
): BudgetContractPdfSignatureLine[] {
    const includePatient = allowPatientSignature || (!allowPatientSignature && !allowProfessionalSignature);
    const includeProfessional = allowProfessionalSignature || (!allowPatientSignature && !allowProfessionalSignature);
    const lines: BudgetContractPdfSignatureLine[] = [];
    if (includePatient) {
        lines.push({
            name: snapshot.patient.name,
            detail: snapshot.patient.cpf ? `CPF: ${formatCpf(snapshot.patient.cpf)}` : null,
            caption: 'Paciente (ou responsável)',
        });
    }
    if (includeProfessional) {
        lines.push({
            name: snapshot.professional.name,
            detail: [snapshot.professional.councilRegistration, snapshot.professional.cpf ? `CPF: ${formatCpf(snapshot.professional.cpf)}` : null]
                .filter(Boolean)
                .join(' • ') || null,
            caption: 'Assinatura do profissional responsável',
        });
    }
    return lines;
}
