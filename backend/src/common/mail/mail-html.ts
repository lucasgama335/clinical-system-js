import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
    'p',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'a',
    'ul',
    'ol',
    'li',
    'h1',
    'h2',
    'h3',
    'blockquote',
    'span',
    'div',
    'hr',
];

const ALLOWED_SCHEMES = ['http', 'https', 'mailto', 'tel'];

/**
 * Sanitiza um fragmento HTML de e-mail (corpo do template) com allowlist estrita.
 * Mantém apenas tags de formatação seguras e links http(s)/mailto/tel, removendo scripts,
 * eventos inline, iframes, estilos e protocolos perigosos. Placeholders `{{variavel}}`
 * em texto ou href relativo são preservados para substituição posterior.
 */
export function sanitizeEmailHtmlFragment(html: string): string {
    const trimmed = html.trim();
    if (!trimmed) {
        return '';
    }

    return sanitizeHtml(trimmed, {
        allowedTags: ALLOWED_TAGS,
        allowedAttributes: {
            a: ['href', 'title', 'target', 'rel'],
        },
        allowedSchemes: ALLOWED_SCHEMES,
        allowedSchemesByTag: {
            a: ALLOWED_SCHEMES,
        },
        allowProtocolRelative: false,
        transformTags: {
            a: (tagName, attribs) => {
                const nextAttribs: Record<string, string> = {};
                const href = attribs.href?.trim();
                // Aceita apenas http(s)/mailto/tel, caminhos relativos e placeholders de template;
                // evita que um link inválido mantenha target/rel órfãos após a filtragem de esquema.
                if (href && (/^(https?:|mailto:|tel:)/i.test(href) || href.startsWith('{{') || href.startsWith('/') || href.startsWith('#'))) {
                    nextAttribs.href = href;
                    nextAttribs.target = '_blank';
                    nextAttribs.rel = 'noopener noreferrer';
                }
                if (attribs.title) nextAttribs.title = attribs.title;
                return { tagName, attribs: nextAttribs };
            },
        },
    }).trim();
}
