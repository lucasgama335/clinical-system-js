import { describe, expect, it, vi } from 'vitest';
import { isInlineSafeMimeType, openSafeBlobInNewTab } from '../openSafeBlob';

describe('[UNIT TEST]: openSafeBlob', () => {
    it('aceita apenas PDF e imagens raster seguras para abertura inline', () => {
        expect(isInlineSafeMimeType('application/pdf')).toBe(true);
        expect(isInlineSafeMimeType('application/pdf; charset=binary')).toBe(true);
        expect(isInlineSafeMimeType('image/jpeg')).toBe(true);
        expect(isInlineSafeMimeType('image/png')).toBe(true);
        expect(isInlineSafeMimeType('image/webp')).toBe(true);

        expect(isInlineSafeMimeType('text/html')).toBe(false);
        expect(isInlineSafeMimeType('image/svg+xml')).toBe(false);
        expect(isInlineSafeMimeType('application/xhtml+xml')).toBe(false);
        expect(isInlineSafeMimeType('')).toBe(false);
    });

    it('força download e fecha janela pré-aberta para MIME não seguro', () => {
        const fakeWindow = {
            close: vi.fn(),
            opener: {} as unknown,
            location: { href: '' },
        } as unknown as Window;
        const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-1');
        const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

        const opened = openSafeBlobInNewTab(
            new Blob(['<script>alert(1)</script>'], { type: 'text/html' }),
            'evil.html',
            fakeWindow,
        );

        expect(opened).toBe(false);
        expect(fakeWindow.close).toHaveBeenCalledTimes(1);
        expect(fakeWindow.location.href).toBe('');
        createObjectURL.mockRestore();
        revokeObjectURL.mockRestore();
    });

    it('abre inline na aba pré-aberta quando o MIME é seguro', () => {
        const fakeWindow = {
            close: vi.fn(),
            opener: {} as unknown,
            location: { href: '' },
        } as unknown as Window;
        const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:safe-pdf');
        const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

        const opened = openSafeBlobInNewTab(
            new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
            'doc.pdf',
            fakeWindow,
        );

        expect(opened).toBe(true);
        expect(fakeWindow.opener).toBeNull();
        expect(fakeWindow.location.href).toBe('blob:safe-pdf');
        expect(fakeWindow.close).not.toHaveBeenCalled();
        createObjectURL.mockRestore();
        revokeObjectURL.mockRestore();
    });
});
