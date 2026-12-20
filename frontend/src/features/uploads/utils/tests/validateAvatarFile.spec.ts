import { describe, expect, it } from 'vitest';
import {
    AVATAR_MAX_SIZE_BYTES,
    UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH,
} from '../../constants/uploadConstants';
import { validateAvatarFile } from '../validateAvatarFile';

function makeFile(name: string, type: string, size = 1024): File {
    return new File([new Uint8Array(size)], name, { type });
}

describe('[UNIT TEST]: validação de arquivo de avatar', () => {
    it('aceita JPEG, PNG e WebP válidos', () => {
        expect(validateAvatarFile(makeFile('foto.jpg', 'image/jpeg'))).toEqual({
            ok: true,
            mimeType: 'image/jpeg',
            originalFilename: 'foto.jpg',
            sizeBytes: 1024,
        });
        expect(validateAvatarFile(makeFile('foto.png', 'image/png')).ok).toBe(true);
        expect(validateAvatarFile(makeFile('foto.webp', 'image/webp')).ok).toBe(true);
    });

    it('normaliza o tipo MIME com espaços e maiúsculas', () => {
        const result = validateAvatarFile(makeFile('foto.png', '  IMAGE/PNG '));
        expect(result).toMatchObject({ ok: true, mimeType: 'image/png' });
    });

    it('rejeita formatos não suportados', () => {
        expect(validateAvatarFile(makeFile('doc.pdf', 'application/pdf'))).toEqual({
            ok: false,
            message: 'Formato inválido. Selecione uma imagem JPEG, PNG ou WebP.',
        });
        expect(validateAvatarFile(makeFile('foto.gif', 'image/gif')).ok).toBe(false);
        expect(validateAvatarFile(makeFile('foto.png', '')).ok).toBe(false);
    });

    it('rejeita arquivo vazio', () => {
        expect(validateAvatarFile(makeFile('vazio.png', 'image/png', 0))).toEqual({
            ok: false,
            message: 'O arquivo selecionado está vazio.',
        });
    });

    it('rejeita arquivo acima do limite de 5 MB', () => {
        const file = makeFile('grande.png', 'image/png');
        Object.defineProperty(file, 'size', { value: AVATAR_MAX_SIZE_BYTES + 1 });

        expect(validateAvatarFile(file)).toEqual({
            ok: false,
            message: 'A imagem excede o limite máximo de 5 MB.',
        });
    });

    it('aceita arquivo exatamente no limite de 5 MB', () => {
        const file = makeFile('limite.png', 'image/png');
        Object.defineProperty(file, 'size', { value: AVATAR_MAX_SIZE_BYTES });

        expect(validateAvatarFile(file)).toMatchObject({
            ok: true,
            sizeBytes: AVATAR_MAX_SIZE_BYTES,
        });
    });

    it('remove caracteres nulos e usa avatar como nome padrão', () => {
        const withNull = validateAvatarFile(makeFile('foto\0.png', 'image/png'));
        expect(withNull).toMatchObject({ ok: true, originalFilename: 'foto.png' });

        const blank = validateAvatarFile(makeFile('\0   ', 'image/png'));
        expect(blank).toMatchObject({ ok: true, originalFilename: 'avatar' });
    });

    it('trunca o nome preservando a extensão curta', () => {
        const longBase = 'a'.repeat(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH);
        const result = validateAvatarFile(makeFile(`${longBase}.png`, 'image/png'));

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.originalFilename).toHaveLength(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH);
            expect(result.originalFilename.endsWith('.png')).toBe(true);
            expect(result.originalFilename.startsWith('a')).toBe(true);
        }
    });

    it('trunca nomes sem extensão curta diretamente no limite', () => {
        const longExtension = `.${'x'.repeat(20)}`;
        const name = `${'b'.repeat(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH)}${longExtension}`;
        const result = validateAvatarFile(makeFile(name, 'image/png'));

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.originalFilename).toHaveLength(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH);
            expect(result.originalFilename).toBe('b'.repeat(UPLOAD_ORIGINAL_FILENAME_MAX_LENGTH));
        }
    });
});
