const INLINE_SAFE_MIME_TYPES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
]);

export function isInlineSafeMimeType(mimeType: string): boolean {
    const normalized = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
    return INLINE_SAFE_MIME_TYPES.has(normalized);
}

export function triggerSafeBlobDownload(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
}

/**
 * Abre um Blob em nova aba somente quando o MIME está na allowlist segura para visualização inline
 * (PDF/JPEG/PNG/WEBP). Para qualquer outro tipo (incluindo HTML/SVG), força download com `<a download>`
 * evitando execução de script same-origin via `blob:`.
 */
export function openSafeBlobInNewTab(
    blob: Blob,
    filename: string,
    preOpenedWindow?: Window | null,
): boolean {
    if (!isInlineSafeMimeType(blob.type)) {
        preOpenedWindow?.close();
        triggerSafeBlobDownload(blob, filename);
        return false;
    }

    const objectUrl = URL.createObjectURL(blob);
    if (preOpenedWindow) {
        preOpenedWindow.opener = null;
        preOpenedWindow.location.href = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        return true;
    }

    const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer');
    if (!opened) {
        URL.revokeObjectURL(objectUrl);
        throw new Error(
            'Não foi possível abrir o arquivo. Verifique se o navegador está bloqueando janelas pop-up.',
        );
    }
    opened.opener = null;
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return true;
}
