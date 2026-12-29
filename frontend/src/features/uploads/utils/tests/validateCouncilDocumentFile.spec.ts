import { describe, expect, it } from 'vitest';
import {
    COUNCIL_DOCUMENT_MAX_SIZE_BYTES,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
} from '../../constants/uploadConstants';
import { validateCouncilDocumentFile } from '../validateCouncilDocumentFile';

function makeFile(name: string, type: string, size = 1024): File {
    return new File([new Uint8Array(size)], name, { type });
}

describe('[UNIT TEST]: validação de documento do conselho profissional', () => {
    it('aceita PDF e imagens permitidas', () => {
        expect(
            validateCouncilDocumentFile(makeFile('carteira.pdf', 'application/pdf')),
        ).toMatchObject({
            ok: true,
            mimeType: 'application/pdf',
            originalFilename: 'carteira.pdf',
        });
        expect(validateCouncilDocumentFile(makeFile('carteira.jpg', 'image/jpeg')).ok).toBe(true);
        expect(validateCouncilDocumentFile(makeFile('carteira.png', 'image/png')).ok).toBe(true);
        expect(validateCouncilDocumentFile(makeFile('carteira.webp', 'image/webp')).ok).toBe(true);
    });

    it('infere o MIME pela extensão quando o navegador não informa o tipo', () => {
        const result = validateCouncilDocumentFile(makeFile('carteira.pdf', ''));
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.mimeType).toBe('application/pdf');
        }
    });

    it('rejeita formatos não permitidos e arquivo vazio', () => {
        expect(validateCouncilDocumentFile(makeFile('documento.docx', 'application/msword')).ok).toBe(
            false,
        );
        expect(validateCouncilDocumentFile(makeFile('animacao.gif', 'image/gif')).ok).toBe(false);
        expect(
            validateCouncilDocumentFile(makeFile('vazio.pdf', 'application/pdf', 0)).ok,
        ).toBe(false);
    });

    it('rejeita arquivo acima de 10 MB e aceita exatamente no limite', () => {
        const big = makeFile('grande.pdf', 'application/pdf');
        Object.defineProperty(big, 'size', { value: COUNCIL_DOCUMENT_MAX_SIZE_BYTES + 1 });
        expect(validateCouncilDocumentFile(big)).toEqual({
            ok: false,
            message: 'O arquivo excede o limite máximo de 10 MB.',
        });

        const exact = makeFile('limite.pdf', 'application/pdf');
        Object.defineProperty(exact, 'size', { value: COUNCIL_DOCUMENT_MAX_SIZE_BYTES });
        expect(validateCouncilDocumentFile(exact).ok).toBe(true);
    });

    it('trunca nome muito longo preservando a extensão', () => {
        const result = validateCouncilDocumentFile(
            makeFile(`${'a'.repeat(300)}.pdf`, 'application/pdf'),
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.originalFilename.length).toBeLessThanOrEqual(
                UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
            );
            expect(result.originalFilename.endsWith('.pdf')).toBe(true);
        }
    });
});
