import { describe, expect, it } from 'vitest';
import {
    SIGNATURE_FILE_MAX_SIZE_BYTES,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
} from '../../constants/uploadConstants';
import { validateSignatureFile } from '../validateSignatureFile';

function makeFile(name: string, type: string, size = 1024): File {
    return new File([new Uint8Array(size)], name, { type });
}

describe('[UNIT TEST]: validação de arquivo de documento assinado', () => {
    it('aceita PDF e imagens permitidas', () => {
        expect(validateSignatureFile(makeFile('assinado.pdf', 'application/pdf'))).toMatchObject({
            ok: true,
            mimeType: 'application/pdf',
            originalFilename: 'assinado.pdf',
        });
        expect(validateSignatureFile(makeFile('assinado.jpg', 'image/jpeg')).ok).toBe(true);
        expect(validateSignatureFile(makeFile('assinado.png', 'image/png')).ok).toBe(true);
        expect(validateSignatureFile(makeFile('assinado.webp', 'image/webp')).ok).toBe(true);
    });

    it('rejeita formatos não permitidos e arquivo vazio', () => {
        expect(validateSignatureFile(makeFile('documento.docx', 'application/msword')).ok).toBe(
            false,
        );
        expect(validateSignatureFile(makeFile('animacao.gif', 'image/gif')).ok).toBe(false);
        expect(validateSignatureFile(makeFile('vazio.pdf', 'application/pdf', 0)).ok).toBe(false);
    });

    it('rejeita arquivo acima de 20 MB e aceita exatamente no limite', () => {
        const big = makeFile('grande.pdf', 'application/pdf');
        Object.defineProperty(big, 'size', { value: SIGNATURE_FILE_MAX_SIZE_BYTES + 1 });
        expect(validateSignatureFile(big)).toEqual({
            ok: false,
            message: 'O arquivo excede o limite máximo de 20 MB.',
        });

        const exact = makeFile('limite.pdf', 'application/pdf');
        Object.defineProperty(exact, 'size', { value: SIGNATURE_FILE_MAX_SIZE_BYTES });
        expect(validateSignatureFile(exact).ok).toBe(true);
    });

    it('trunca nome muito longo preservando a extensão', () => {
        const result = validateSignatureFile(makeFile(`${'a'.repeat(300)}.pdf`, 'application/pdf'));
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.originalFilename.length).toBeLessThanOrEqual(
                UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
            );
            expect(result.originalFilename.endsWith('.pdf')).toBe(true);
        }
    });
});
