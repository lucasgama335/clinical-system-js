const SENSITIVE_HEADER_NAMES = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key']);

const SENSITIVE_SPAN_ATTRIBUTE_KEYS = new Set([
    'url.query',
    'http.query',
    'http.request.query',
    'query_string',
    'http.request.body',
    'http.response.body',
    'cookie',
    'cookies',
    'set-cookie',
    'http.cookies',
    'authorization',
    'proxy-authorization',
    'x-api-key',
]);

const URL_SPAN_ATTRIBUTE_KEYS = new Set(['url.full', 'http.url', 'http.target', 'url.path']);

const HTTP_METHOD_PATH_WITH_QUERY_REGEX = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\/[^\s?]*\?[^\s#]*/i;
const URL_WITH_QUERY_REGEX = /(https?:\/\/[^\s?#]+)\?[^\s#]*/gi;
const DRIZZLE_PARAMS_SUFFIX_REGEX = /\bparams:\s*[\s\S]*$/i;
const POSTGRES_KEY_DETAIL_REGEX = /\bKey\s*\([^)]+\)=\([^)]*\)/gi;
const EMAIL_ADDRESS_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const CPF_LITERAL_REGEX = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;

export interface SentryRequestLike {
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, unknown>;
    query_string?: unknown;
    url?: string;
}

export interface SentryExceptionValueLike {
    type?: string;
    value?: string;
    [key: string]: unknown;
}

export interface SentryEventLike {
    message?: string;
    request?: SentryRequestLike;
    exception?: {
        values?: SentryExceptionValueLike[];
    };
}

export interface SentrySpanLike {
    description?: string;
    name?: string;
    data?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
}

/**
 * Remove parâmetros literais do DrizzleQueryError (`params: [...]`), detalhes de constraint
 * do PostgreSQL (`Key (col)=(val)`) e endereços de e-mail antes de gravar em logs ou enviar ao Sentry.
 */
export function sanitizeSensitiveErrorText(value: string): string {
    return value
        .replace(DRIZZLE_PARAMS_SUFFIX_REGEX, 'params: [REDACTED]')
        .replace(POSTGRES_KEY_DETAIL_REGEX, 'Key ([REDACTED])=([REDACTED])')
        .replace(EMAIL_ADDRESS_REGEX, '[REDACTED_EMAIL]')
        .replace(CPF_LITERAL_REGEX, '[REDACTED_CPF]');
}

export function redactSensitiveUrlPath(value: string): string {
    return value
        .replace(/(\/api\/public\/appointments\/confirm\/)[^/?#]+/gi, '$1[redacted]')
        .replace(/(\/api\/tv-panel\/pairing\/)[^/?#]+(\/status)/gi, '$1[redacted]$2');
}

function stripQueryFromUrl(value: string): string {
    const queryIndex = value.indexOf('?');
    const stripped =
        queryIndex === -1
            ? value
            : (() => {
                  const hashIndex = value.indexOf('#', queryIndex);
                  return hashIndex === -1 ? value.slice(0, queryIndex) : `${value.slice(0, queryIndex)}${value.slice(hashIndex)}`;
              })();
    return redactSensitiveUrlPath(stripped);
}

function sanitizeSpanText(value: string): string {
    let next = value;
    if (next.includes('?')) {
        if (next.includes('://')) {
            next = next.replace(URL_WITH_QUERY_REGEX, '$1');
        } else if (HTTP_METHOD_PATH_WITH_QUERY_REGEX.test(next)) {
            next = next.replace(/\?[^\s#]*/, '');
        }
    }
    return redactSensitiveUrlPath(next);
}

function stripSensitiveHeaders(headers: Record<string, unknown>): Record<string, unknown> {
    const cleanedHeaders: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(headers)) {
        if (!SENSITIVE_HEADER_NAMES.has(key.toLowerCase())) {
            cleanedHeaders[key] = value;
        }
    }
    return cleanedHeaders;
}

function isSensitiveSpanHeaderKey(lowerKey: string): boolean {
    if (lowerKey.startsWith('http.request.header.')) {
        const headerName = lowerKey.slice('http.request.header.'.length).replaceAll('_', '-');
        return SENSITIVE_HEADER_NAMES.has(headerName);
    }

    if (lowerKey.startsWith('http.response.header.')) {
        const headerName = lowerKey.slice('http.response.header.'.length).replaceAll('_', '-');
        return SENSITIVE_HEADER_NAMES.has(headerName);
    }

    return false;
}

function isSensitiveSpanKey(key: string): boolean {
    const lowerKey = key.toLowerCase();
    return SENSITIVE_SPAN_ATTRIBUTE_KEYS.has(lowerKey) || isSensitiveSpanHeaderKey(lowerKey);
}

function sanitizeAttributeValue(key: string, value: unknown): unknown {
    const lowerKey = key.toLowerCase();

    if (lowerKey === 'http.request.headers' || lowerKey === 'http.response.headers') {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            return stripSensitiveHeaders(value as Record<string, unknown>);
        }
        return undefined;
    }

    if (URL_SPAN_ATTRIBUTE_KEYS.has(lowerKey)) {
        if (typeof value === 'string') {
            return stripQueryFromUrl(value);
        }

        // Suporta envelopes de atributos em spans de streaming ({ value, type })
        if (value && typeof value === 'object' && 'value' in value && typeof (value as { value: unknown }).value === 'string') {
            return {
                ...(value as Record<string, unknown>),
                value: stripQueryFromUrl((value as { value: string }).value),
            };
        }
    }

    return value;
}

function sanitizeSpanRecord(record: Record<string, unknown>): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
        if (isSensitiveSpanKey(key)) {
            continue;
        }

        const sanitizedValue = sanitizeAttributeValue(key, value);
        if (sanitizedValue !== undefined) {
            cleaned[key] = sanitizedValue;
        }
    }

    return cleaned;
}

export function sanitizeSentryEvent<T extends object>(event: T): T {
    const candidate = event as T & SentryEventLike;
    let changed = false;
    const sanitized: T & SentryEventLike = { ...candidate };

    if (typeof candidate.message === 'string') {
        const cleanedMessage = sanitizeSensitiveErrorText(candidate.message);
        if (cleanedMessage !== candidate.message) {
            sanitized.message = cleanedMessage;
            changed = true;
        }
    }

    if (candidate.exception?.values && Array.isArray(candidate.exception.values)) {
        let exceptionChanged = false;
        const cleanedValues = candidate.exception.values.map((ex) => {
            if (typeof ex.value !== 'string') {
                return ex;
            }
            const cleanedValue = sanitizeSensitiveErrorText(ex.value);
            if (cleanedValue !== ex.value) {
                exceptionChanged = true;
                return { ...ex, value: cleanedValue };
            }
            return ex;
        });

        if (exceptionChanged) {
            sanitized.exception = {
                ...candidate.exception,
                values: cleanedValues,
            };
            changed = true;
        }
    }

    if (candidate.request && typeof candidate.request === 'object') {
        const sanitizedRequest: SentryRequestLike = { ...candidate.request };

        delete sanitizedRequest.cookies;
        delete sanitizedRequest.data;
        delete sanitizedRequest.query_string;

        if (typeof sanitizedRequest.url === 'string') {
            sanitizedRequest.url = stripQueryFromUrl(sanitizedRequest.url);
        }

        if (sanitizedRequest.headers && typeof sanitizedRequest.headers === 'object') {
            sanitizedRequest.headers = stripSensitiveHeaders(sanitizedRequest.headers);
        }

        sanitized.request = sanitizedRequest;
        changed = true;
    }

    return changed ? sanitized : event;
}

export function sanitizeSentrySpan<T extends object>(span: T): T {
    const candidate = span as T & SentrySpanLike;
    const sanitized: T & SentrySpanLike = { ...candidate };

    if (typeof candidate.description === 'string') {
        sanitized.description = sanitizeSpanText(candidate.description);
    }

    if (typeof candidate.name === 'string') {
        sanitized.name = sanitizeSpanText(candidate.name);
    }

    if (candidate.data && typeof candidate.data === 'object' && !Array.isArray(candidate.data)) {
        sanitized.data = sanitizeSpanRecord(candidate.data);
    }

    if (candidate.attributes && typeof candidate.attributes === 'object' && !Array.isArray(candidate.attributes)) {
        sanitized.attributes = sanitizeSpanRecord(candidate.attributes);
    }

    return sanitized;
}
