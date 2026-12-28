import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AppError } from '@/common/exceptions/AppError';
import type { AutentiqueDocumentPayload, AutentiqueSignaturePayload } from '../document-signatures.types';

export interface AutentiqueCreateDocumentInput {
    name: string;
    pdf: Buffer;
    filename: string;
    signers: Array<{ name: string }>;
    sandbox: boolean;
}

export interface AutentiqueCreateDocumentResult {
    id: string;
    signatures: AutentiqueSignaturePayload[];
}

export interface IAutentiqueClient {
    isConfigured(): boolean;
    createDocument(input: AutentiqueCreateDocumentInput): Promise<AutentiqueCreateDocumentResult>;
    createLinkToSignature(publicId: string): Promise<string>;
    getDocument(documentId: string): Promise<AutentiqueDocumentPayload>;
    deleteDocument(documentId: string): Promise<void>;
    downloadFile(url: string): Promise<Buffer>;
}

const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECT_HOPS = 3;

function isPrivateOrReservedIp(ip: string): boolean {
    const normalized = ip.toLowerCase();
    const mappedV4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : null;
    const candidate = mappedV4 && isIP(mappedV4) === 4 ? mappedV4 : normalized;
    const version = isIP(candidate);
    if (version === 4) {
        const parts = candidate.split('.').map(Number);
        if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a >= 224) return true;
        return false;
    }
    if (version === 6) {
        if (candidate === '::' || candidate === '::1') return true;
        if (candidate.startsWith('fc') || candidate.startsWith('fd')) return true;
        if (/^fe[89ab]/.test(candidate)) return true;
        return false;
    }
    return true;
}

async function assertSafeDownloadUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
        parsed = new URL(rawUrl);
    } catch {
        throw new AppError('URL de download da Autentique inválida.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
    if (parsed.protocol !== 'https:') {
        throw new AppError('Protocolo de download não permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
    const hostname = parsed.hostname;
    if (!hostname) {
        throw new AppError('URL de download da Autentique inválida.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
    if (isIP(hostname)) {
        if (isPrivateOrReservedIp(hostname)) {
            throw new AppError('Endereço de destino não permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
        }
        return parsed;
    }
    let addresses: Array<{ address: string }>;
    try {
        addresses = await dnsLookup(hostname, { all: true });
    } catch {
        throw new AppError('Não foi possível resolver o host de download.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
    if (addresses.length === 0 || addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
        throw new AppError('Endereço de destino não permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
    return parsed;
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
        const parsedLen = Number(contentLengthHeader);
        if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
            throw new AppError('O arquivo retornado pela Autentique excede o tamanho máximo permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
        }
    }
    if (!response.body) {
        const buf = Buffer.from(await response.arrayBuffer());
        if (buf.byteLength > maxBytes) {
            throw new AppError('O arquivo retornado pela Autentique excede o tamanho máximo permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
        }
        return buf;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
                await reader.cancel().catch(() => undefined);
                throw new AppError('O arquivo retornado pela Autentique excede o tamanho máximo permitido.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    return Buffer.concat(chunks, totalBytes);
}

export interface AutentiqueClientConfig {
    token?: string;
    apiUrl: string;
    timeoutMs: number;
}

interface GraphQLErrorShape {
    message?: string;
}

interface GraphQLResponse<T> {
    data?: T;
    errors?: GraphQLErrorShape[];
}

interface AutentiqueEventDate {
    created_at?: string | null;
}

interface AutentiqueSignatureResponse {
    public_id: string;
    name?: string | null;
    email?: string | null;
    signed?: AutentiqueEventDate | null;
    rejected?: AutentiqueEventDate | null;
    viewed?: AutentiqueEventDate | null;
    reason?: string | null;
    action?: { name?: string | null } | string | null;
    user?: { id?: string | null; name?: string | null; email?: string | null } | null;
    link?: { short_link?: string | null } | null;
}

interface AutentiqueDocumentResponse {
    id: string;
    name: string;
    sandbox?: boolean | number | null;
    files?: {
        original?: string | null;
        signed?: string | null;
        certified?: string | null;
        pades?: string | null;
    } | null;
    signatures?: AutentiqueSignatureResponse[] | null;
}

const SIGNATURE_FIELDS = `
    public_id
    name
    email
    action { name }
    user { id name email }
    signed { created_at }
    rejected { created_at }
    viewed { created_at }
    link { short_link }
`;

const DOCUMENT_FIELDS = `
    id
    name
    sandbox
    files { original signed certified pades }
    signatures { ${SIGNATURE_FIELDS} }
`;

function parseDate(value: string | null | undefined): Date | null {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function mapSignature(signature: AutentiqueSignatureResponse): AutentiqueSignaturePayload {
    return {
        publicId: signature.public_id,
        name: signature.name ?? null,
        email: signature.email ?? null,
        shortLink: signature.link?.short_link ?? null,
        signedAt: parseDate(signature.signed?.created_at),
        rejectedAt: parseDate(signature.rejected?.created_at),
        viewedAt: parseDate(signature.viewed?.created_at),
        rejectionReason: signature.reason ?? null,
    };
}

/**
 * A Autentique inclui automaticamente uma assinatura do autor da conta (action null) na resposta.
 * Apenas signatários com ação definida (ex.: SIGN) devem ser considerados.
 */
function isActionableSignature(signature: AutentiqueSignatureResponse): boolean {
    if (signature.action === undefined) return true;
    if (signature.action === null) return false;
    if (typeof signature.action === 'string') return signature.action.trim().length > 0;
    return Boolean(signature.action.name);
}

function mapDocument(document: AutentiqueDocumentResponse): AutentiqueDocumentPayload {
    return {
        id: document.id,
        name: document.name,
        sandbox: Boolean(document.sandbox),
        files: {
            original: document.files?.original ?? null,
            signed: document.files?.signed ?? null,
            certified: document.files?.certified ?? null,
            pades: document.files?.pades ?? null,
        },
        signatures: (document.signatures ?? []).filter(isActionableSignature).map(mapSignature),
    };
}

function errorMessageFromBody(body: unknown): string | null {
    if (!body || typeof body !== 'object') return null;
    const errors = (body as { errors?: unknown }).errors;
    if (!Array.isArray(errors) || errors.length === 0) return null;
    const first = errors[0] as { message?: unknown };
    return typeof first?.message === 'string' ? first.message : 'Erro desconhecido na API Autentique.';
}

export class AutentiqueClient implements IAutentiqueClient {
    private readonly token?: string;
    private readonly apiUrl: string;
    private readonly timeoutMs: number;

    constructor(config: AutentiqueClientConfig) {
        this.token = config.token?.trim() || undefined;
        this.apiUrl = config.apiUrl;
        this.timeoutMs = config.timeoutMs;
    }

    isConfigured(): boolean {
        return Boolean(this.token);
    }

    private assertConfigured(): string {
        if (!this.token) {
            throw new AppError('Integração com a Autentique não configurada. Defina AUTENTIQUE_API_TOKEN no servidor.', 503, 'DOCUMENT_SIGNATURE_NOT_CONFIGURED');
        }
        return this.token;
    }

    private async requestGraphQL<T>(query: string, variables: Record<string, unknown>, operationLabel: string): Promise<T> {
        const token = this.assertConfigured();
        let response: Response;
        try {
            response = await fetch(this.apiUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({ query, variables }),
                signal: AbortSignal.timeout(this.timeoutMs),
            });
        } catch (error) {
            const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
            throw new AppError(
                isTimeout ? 'A Autentique demorou para responder. Tente novamente em instantes.' : 'Não foi possível conectar à Autentique.',
                isTimeout ? 504 : 502,
                isTimeout ? 'AUTENTIQUE_TIMEOUT' : 'AUTENTIQUE_UNAVAILABLE',
            );
        }

        let body: unknown;
        try {
            body = await response.json();
        } catch {
            body = null;
        }

        if (!response.ok) {
            const apiMessage = errorMessageFromBody(body);
            if (response.status === 429) {
                throw new AppError('Limite de requisições da Autentique atingido. Aguarde alguns instantes e tente novamente.', 429, 'AUTENTIQUE_RATE_LIMITED');
            }
            throw new AppError(apiMessage ? `Autentique: ${apiMessage}` : `Falha na Autentique (${operationLabel}).`, 502, 'AUTENTIQUE_REQUEST_FAILED');
        }

        const payload = body as GraphQLResponse<T> | null;
        if (!payload || payload.errors?.length) {
            const message = payload?.errors?.[0]?.message ?? 'Resposta inválida da Autentique.';
            throw new AppError(`Autentique: ${message}`, 502, 'AUTENTIQUE_REQUEST_FAILED');
        }
        if (!payload.data) {
            throw new AppError('Resposta vazia da Autentique.', 502, 'AUTENTIQUE_REQUEST_FAILED');
        }
        return payload.data;
    }

    async createDocument(input: AutentiqueCreateDocumentInput): Promise<AutentiqueCreateDocumentResult> {
        const token = this.assertConfigured();
        const sandboxArgument = input.sandbox ? 'sandbox: true, ' : '';
        const mutation = `
            mutation CreateDocumentMutation($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) {
                createDocument(${sandboxArgument}document: $document, signers: $signers, file: $file) {
                    id
                    name
                    signatures { ${SIGNATURE_FIELDS} }
                }
            }
        `;
        const form = new FormData();
        form.append(
            'operations',
            JSON.stringify({
                query: mutation,
                variables: {
                    document: { name: input.name, refusable: true },
                    signers: input.signers.map((signer) => ({ name: signer.name, action: 'SIGN' })),
                    file: null,
                },
            }),
        );
        form.append('map', JSON.stringify({ file: ['variables.file'] }));
        form.append('file', new Blob([new Uint8Array(input.pdf)], { type: 'application/pdf' }), input.filename);

        let response: Response;
        try {
            response = await fetch(this.apiUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'application/json',
                },
                body: form,
                signal: AbortSignal.timeout(this.timeoutMs),
            });
        } catch (error) {
            const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
            throw new AppError(
                isTimeout
                    ? 'A Autentique demorou para responder ao criar o documento. Verifique o painel antes de tentar novamente.'
                    : 'Não foi possível conectar à Autentique para criar o documento.',
                isTimeout ? 504 : 502,
                isTimeout ? 'AUTENTIQUE_TIMEOUT' : 'AUTENTIQUE_UNAVAILABLE',
            );
        }

        let body: unknown;
        try {
            body = await response.json();
        } catch {
            body = null;
        }
        if (!response.ok) {
            const apiMessage = errorMessageFromBody(body);
            if (response.status === 429) {
                throw new AppError('Limite de requisições da Autentique atingido. Aguarde alguns instantes e tente novamente.', 429, 'AUTENTIQUE_RATE_LIMITED');
            }
            throw new AppError(apiMessage ? `Autentique: ${apiMessage}` : 'Falha ao criar documento na Autentique.', 502, 'AUTENTIQUE_REQUEST_FAILED');
        }
        const payload = body as GraphQLResponse<{ createDocument?: AutentiqueDocumentResponse | null }> | null;
        if (!payload || payload.errors?.length) {
            const message = payload?.errors?.[0]?.message ?? 'Resposta inválida da Autentique.';
            throw new AppError(`Autentique: ${message}`, 502, 'AUTENTIQUE_REQUEST_FAILED');
        }
        const created = payload.data?.createDocument;
        if (!created?.id) {
            throw new AppError('A Autentique não retornou o documento criado.', 502, 'AUTENTIQUE_REQUEST_FAILED');
        }
        return {
            id: created.id,
            signatures: (created.signatures ?? []).filter(isActionableSignature).map(mapSignature),
        };
    }

    async createLinkToSignature(publicId: string): Promise<string> {
        const data = await this.requestGraphQL<{ createLinkToSignature?: { short_link?: string | null } | null }>(
            `mutation CreateLinkToSignature($publicId: UUID!) {
                createLinkToSignature(public_id: $publicId) { short_link }
            }`,
            { publicId },
            'gerar link de assinatura',
        );
        const shortLink = data.createLinkToSignature?.short_link;
        if (!shortLink) {
            throw new AppError('A Autentique não retornou o link de assinatura.', 502, 'AUTENTIQUE_LINK_MISSING');
        }
        return shortLink;
    }

    async getDocument(documentId: string): Promise<AutentiqueDocumentPayload> {
        const data = await this.requestGraphQL<{ document?: AutentiqueDocumentResponse | null }>(
            `query GetDocument($id: UUID!) {
                document(id: $id) { ${DOCUMENT_FIELDS} }
            }`,
            { id: documentId },
            'consultar documento',
        );
        if (!data.document?.id) {
            throw new AppError('Documento não encontrado na Autentique.', 404, 'AUTENTIQUE_DOCUMENT_NOT_FOUND');
        }
        return mapDocument(data.document);
    }

    async deleteDocument(documentId: string): Promise<void> {
        await this.requestGraphQL<{ deleteDocument?: boolean | null }>(`mutation DeleteDocument($id: UUID!) { deleteDocument(id: $id) }`, { id: documentId }, 'cancelar documento');
    }

    async downloadFile(url: string): Promise<Buffer> {
        let currentUrl = url;
        let lastOrigin: string | null = null;
        for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
            const parsed = await assertSafeDownloadUrl(currentUrl);
            const isAutentiqueHost = parsed.hostname === 'autentique.com.br' || parsed.hostname.endsWith('.autentique.com.br');
            const headers: Record<string, string> = {};
            if (isAutentiqueHost && (lastOrigin === null || lastOrigin === parsed.origin)) {
                headers.Authorization = `Bearer ${this.assertConfigured()}`;
            }
            let response: Response;
            try {
                response = await fetch(parsed.toString(), {
                    method: 'GET',
                    headers,
                    redirect: 'manual',
                    signal: AbortSignal.timeout(this.timeoutMs),
                });
            } catch {
                throw new AppError('Não foi possível baixar o arquivo da Autentique.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
            }
            if (response.status >= 300 && response.status < 400) {
                const location = response.headers.get('location');
                if (!location || hop === MAX_REDIRECT_HOPS) {
                    throw new AppError('Não foi possível baixar o arquivo da Autentique.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
                }
                lastOrigin = parsed.origin;
                currentUrl = new URL(location, parsed).toString();
                continue;
            }
            if (!response.ok) {
                throw new AppError('Não foi possível baixar o arquivo da Autentique.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
            }
            return readResponseWithLimit(response, MAX_DOWNLOAD_BYTES);
        }
        throw new AppError('Não foi possível baixar o arquivo da Autentique.', 502, 'AUTENTIQUE_DOWNLOAD_FAILED');
    }
}
