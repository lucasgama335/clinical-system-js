import { AppError } from '@/common/exceptions/AppError';
import { env } from '@/env';
import { normalizeBrazilianPhone } from '@/modules/whatsapp/domain/phone';
import crypto from 'node:crypto';
import type {
    AutentiqueDocumentPayload,
    AutentiqueSignaturePayload,
    DocumentSignatureRequestWithSigners,
    DocumentSignatureSignerRecord,
    DocumentSignatureStatus,
    DocumentSignatureTargetType,
} from '../document-signatures.types';

export interface ParsedAutentiqueWebhookEvent {
    eventId: string;
    eventType: string;
    documentId: string | null;
    signaturePublicId: string | null;
    signature: AutentiqueSignaturePayload | null;
    signatures: AutentiqueSignaturePayload[];
    files: AutentiqueDocumentPayload['files'] | null;
    sanitizedPayload: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseDateValue(value: unknown): Date | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isActionableWebhookSignature(raw: Record<string, unknown>): boolean {
    if (!('action' in raw) || raw.action === undefined) return true;
    if (raw.action === null) return false;
    if (typeof raw.action === 'string') return raw.action.trim().length > 0;
    if (isRecord(raw.action)) return typeof raw.action.name === 'string' && raw.action.name.trim().length > 0;
    return false;
}

function mapAutentiqueWebhookSignature(raw: unknown): AutentiqueSignaturePayload | null {
    if (!isRecord(raw) || typeof raw.public_id !== 'string') return null;
    const signed = isRecord(raw.signed) ? parseDateValue(raw.signed.created_at) : parseDateValue(raw.signed);
    const rejected = isRecord(raw.rejected) ? parseDateValue(raw.rejected.created_at) : parseDateValue(raw.rejected);
    const viewed = isRecord(raw.viewed) ? parseDateValue(raw.viewed.created_at) : parseDateValue(raw.viewed);
    return {
        publicId: raw.public_id,
        name: typeof raw.name === 'string' ? raw.name : null,
        email: typeof raw.email === 'string' ? raw.email : null,
        shortLink: null,
        signedAt: signed,
        rejectedAt: rejected,
        viewedAt: viewed,
        rejectionReason: typeof raw.reason === 'string' ? raw.reason : null,
    };
}

function mapAutentiqueWebhookFiles(raw: unknown): AutentiqueDocumentPayload['files'] | null {
    if (!isRecord(raw)) return null;
    const pick = (key: string): string | null => (typeof raw[key] === 'string' ? (raw[key] as string) : null);
    return { original: pick('original'), signed: pick('signed'), certified: pick('certified'), pades: pick('pades') };
}

export function parseAutentiqueWebhookPayload(payload: unknown): ParsedAutentiqueWebhookEvent {
    if (!isRecord(payload) || !isRecord(payload.event)) {
        throw new AppError('Payload de webhook inválido.', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }
    const event = payload.event;
    if (typeof event.id !== 'string' || !event.id || typeof event.type !== 'string' || !event.type || !isRecord(event.data)) {
        throw new AppError('Payload de webhook inválido.', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }
    // A Autentique envia o recurso diretamente em `event.data` (ex.: data.object = "document").
    // Alguns exemplos antigos da documentação usam `event.data.object` como objeto aninhado; aceitamos os dois formatos.
    const nestedObject = isRecord(event.data.object) ? event.data.object : null;
    const object = nestedObject ?? event.data;
    const objectType = nestedObject ? (typeof nestedObject.object === 'string' ? nestedObject.object : '') : typeof event.data.object === 'string' ? event.data.object : '';
    let documentId: string | null = null;
    let signaturePublicId: string | null = null;
    let signature: AutentiqueSignaturePayload | null = null;
    let signatures: AutentiqueSignaturePayload[] = [];
    let files: AutentiqueDocumentPayload['files'] | null = null;

    if (objectType === 'document') {
        documentId = typeof object.id === 'string' ? object.id : null;
        if (Array.isArray(object.signatures)) {
            signatures = object.signatures
                .filter((item): item is Record<string, unknown> => isRecord(item) && isActionableWebhookSignature(item))
                .map(mapAutentiqueWebhookSignature)
                .filter((item): item is AutentiqueSignaturePayload => Boolean(item));
        }
        files = mapAutentiqueWebhookFiles(object.files);
        const sandbox = Boolean(object.sandbox);
        const sanitized: Record<string, unknown> = {
            id: event.id,
            type: event.type,
            createdAt: typeof event.created_at === 'string' ? event.created_at : null,
            objectType,
            documentId,
            sandbox,
            signaturePublicIds: signatures.map((item) => item.publicId),
        };
        return { eventId: event.id, eventType: event.type, documentId, signaturePublicId, signature, signatures, files, sanitizedPayload: sanitized };
    }

    if (objectType === 'signature') {
        signature = mapAutentiqueWebhookSignature(object);
        signaturePublicId = signature?.publicId ?? null;
        documentId = typeof object.document === 'string' ? object.document : null;
        const sanitized: Record<string, unknown> = {
            id: event.id,
            type: event.type,
            createdAt: typeof event.created_at === 'string' ? event.created_at : null,
            objectType,
            documentId,
            signaturePublicId,
        };
        return {
            eventId: event.id,
            eventType: event.type,
            documentId,
            signaturePublicId,
            signature,
            signatures: signature ? [signature] : [],
            files: null,
            sanitizedPayload: sanitized,
        };
    }

    const sanitized: Record<string, unknown> = {
        id: event.id,
        type: event.type,
        createdAt: typeof event.created_at === 'string' ? event.created_at : null,
        objectType: objectType || null,
        documentId: typeof object.document === 'string' ? object.document : null,
        signaturePublicId: typeof object.public_id === 'string' ? object.public_id : null,
    };
    return { eventId: event.id, eventType: event.type, documentId, signaturePublicId, signature, signatures, files, sanitizedPayload: sanitized };
}

export function verifyAutentiqueWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string | undefined): boolean {
    if (!secret) return false;
    if (!signatureHeader) return false;
    const normalized = signatureHeader
        .trim()
        .replace(/^sha256=/i, '')
        .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(normalized)) return false;
    const calculated = crypto.createHmac('sha256', secret).update(rawBody).digest();
    const received = Buffer.from(normalized, 'hex');
    return calculated.length === received.length && crypto.timingSafeEqual(calculated, received);
}

export function sourceStatus(signature: AutentiqueSignaturePayload): DocumentSignatureSignerRecord['status'] {
    if (signature.signedAt) return 'signed';
    if (signature.rejectedAt) return 'rejected';
    if (signature.viewedAt) return 'viewed';
    return 'pending';
}

export function mergeSignerStatus(
    current: DocumentSignatureSignerRecord['status'],
    incoming: DocumentSignatureSignerRecord['status'],
): DocumentSignatureSignerRecord['status'] {
    if (current === 'signed') return 'signed';
    if (current === 'rejected' && incoming !== 'signed' && incoming !== 'rejected') return 'rejected';
    if (incoming === 'failed') return 'failed';
    if (incoming === 'signed' || incoming === 'rejected') return incoming;
    if (incoming === 'viewed') return 'viewed';
    return current;
}

export function deriveRequestStatus(signers: DocumentSignatureSignerRecord[]): DocumentSignatureStatus {
    if (signers.some((signer) => signer.status === 'rejected')) return 'rejected';
    if (signers.length > 0 && signers.every((signer) => signer.status === 'signed')) return 'signed';
    if (signers.some((signer) => signer.status === 'signed')) return 'partially_signed';
    return 'pending';
}

export function errorMessage(error: unknown): string {
    if (error instanceof AppError) return error.message;
    if (error instanceof Error) {
        if (error.name === 'DrizzleQueryError' || error.message.startsWith('Failed query:')) {
            return 'Não foi possível salvar os dados da assinatura digital.';
        }
        return error.message;
    }
    return 'Erro desconhecido.';
}

export function formatShortDate(date: Date): string {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

export function targetIdOfRequest(request: DocumentSignatureRequestWithSigners['request']): string {
    if (request.targetType === 'clinical_evolution') return request.clinicalEvolutionId ?? '';
    if (request.targetType === 'patient_document') return request.patientDocumentId ?? '';
    return request.budgetContractId ?? '';
}

export function targetEntityType(targetType: DocumentSignatureTargetType): string {
    if (targetType === 'clinical_evolution') return 'patient_clinical_evolution';
    if (targetType === 'patient_document') return 'patient_document';
    return 'patient_budget_contract';
}

export function targetTimelineCategory(targetType: DocumentSignatureTargetType): 'clinical' | 'document' {
    return targetType === 'clinical_evolution' ? 'clinical' : 'document';
}

export function targetLabel(targetType: DocumentSignatureTargetType): string {
    if (targetType === 'clinical_evolution') return 'evolução clínica';
    if (targetType === 'patient_document') return 'documento';
    return 'contrato do orçamento';
}

export function buildSignatureMessage(signer: Pick<DocumentSignatureSignerRecord, 'name' | 'role' | 'signatureUrl'>, title: string): string | null {
    if (!signer.signatureUrl) return null;
    const firstName = signer.name.trim().split(/\s+/)[0] || signer.name;
    return signer.role === 'professional'
        ? `Olá, ${firstName}! O documento "${title}" está disponível para assinatura digital. Acesse seu link pessoal: ${signer.signatureUrl}\n\nSe você não reconhece esta solicitação, ignore esta mensagem.`
        : `Olá, ${firstName}! A ${env.CLINIC_NAME} enviou o documento "${title}" para assinatura digital. Acesse o link pessoal: ${signer.signatureUrl}\n\nSe você não reconhece esta solicitação, ignore esta mensagem.`;
}

export function buildWaMeUrl(phone: string | null, message: string | null): string | null {
    if (!phone || !message) return null;
    const normalizedPhone = normalizeBrazilianPhone(phone) ?? phone.replace(/\D/g, '');
    if (!normalizedPhone) return null;
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
