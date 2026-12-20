import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    buildStorageKey,
    buildUploadContentUrl,
    computeSha256,
    sanitizeOriginalFilename,
} from '../utils/uploads.helpers';
import type { UploadPurpose } from '../policies/uploads.policies';

describe('[UNIT TEST]: Módulo de Uploads - Helpers', () => {
    describe('[function]: sanitizeOriginalFilename', () => {
        it('deve remover diretórios (Windows e POSIX) preservando apenas o basename', () => {
            expect(sanitizeOriginalFilename('C:\\Users\\evil\\foto.png')).toBe('foto.png');
            expect(sanitizeOriginalFilename('/etc/passwd/../avatar.jpg')).toBe('avatar.jpg');
            expect(sanitizeOriginalFilename('  pasta/subpasta/foto final.webp  ')).toBe('foto final.webp');
        });

        it('deve remover caracteres de controle e bidi e substituir controle por espaço', () => {
            expect(sanitizeOriginalFilename('foo\u0000bar\u202E.png')).toBe('foo bar.png');
            expect(sanitizeOriginalFilename('foto\u2066.png')).toBe('foto.png');
            expect(sanitizeOriginalFilename('a\tb\nc.png')).toBe('a b c.png');
        });

        it('deve remover caracteres proibidos em nomes de arquivo e normalizar espaços', () => {
            expect(sanitizeOriginalFilename('a<b>c:"d|e?f*g;h.png')).toBe('abcdefgh.png');
            expect(sanitizeOriginalFilename('  minha    foto   .png  ')).toBe('minha foto .png');
        });

        it('deve retornar fallback quando o nome estiver vazio, só com espaços, só com pontos ou diretórios', () => {
            expect(sanitizeOriginalFilename('')).toBe('arquivo');
            expect(sanitizeOriginalFilename('   ')).toBe('arquivo');
            expect(sanitizeOriginalFilename('...')).toBe('arquivo');
            expect(sanitizeOriginalFilename('///')).toBe('arquivo');
        });

        it('deve truncar nomes longos preservando a extensão quando ela é razoável', () => {
            const longName = `${'a'.repeat(300)}.png`;
            const sanitized = sanitizeOriginalFilename(longName);

            expect(sanitized).toHaveLength(255);
            expect(sanitized.endsWith('.png')).toBe(true);
            expect(sanitized.slice(0, -4)).toHaveLength(251);
        });

        it('deve truncar para 255 caracteres quando não há extensão ou a extensão é excessivamente longa', () => {
            const noExtension = sanitizeOriginalFilename('a'.repeat(300));
            expect(noExtension).toHaveLength(255);

            const weirdExtension = sanitizeOriginalFilename(`${'b'.repeat(300)}.verylongextension`);
            expect(weirdExtension).toHaveLength(255);
            expect(weirdExtension.endsWith('.verylongextension')).toBe(false);
        });
    });

    describe('[function]: buildStorageKey', () => {
        it('deve gerar chave no formato purpose/ano/mês/uuid.extensão', () => {
            const key = buildStorageKey('user_avatar', '.PNG', new Date('2026-02-15T12:00:00.000Z'));

            expect(key).toMatch(/^user_avatar\/2026\/02\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/);
        });

        it('deve rejeitar finalidade, extensão e data de referência inválidas', () => {
            expect(() => buildStorageKey('invalid_purpose' as UploadPurpose, 'png')).toThrow('Finalidade de upload inválida');
            expect(() => buildStorageKey('user_avatar', '')).toThrow('Extensão de arquivo inválida');
            expect(() => buildStorageKey('user_avatar', '../png')).toThrow('Extensão de arquivo inválida');
            expect(() => buildStorageKey('user_avatar', 'muito-longa-para-extensao')).toThrow('Extensão de arquivo inválida');
            expect(() => buildStorageKey('user_avatar', 'png', new Date('invalid'))).toThrow('Data de referência inválida');
        });
    });

    describe('[function]: computeSha256', () => {
        it('deve calcular o hash SHA-256 em hexadecimal de Buffer e Uint8Array', () => {
            const data = Buffer.from('abc');
            const expected = createHash('sha256').update(data).digest('hex');

            expect(computeSha256(data)).toBe(expected);
            expect(computeSha256(new Uint8Array([97, 98, 99]))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
        });
    });

    describe('[function]: buildUploadContentUrl', () => {
        it('deve gerar URL de conteúdo fazendo trim e encode do ID', () => {
            expect(buildUploadContentUrl('  abc123  ')).toBe('/api/uploads/abc123/content');
            expect(buildUploadContentUrl('a/b c')).toBe('/api/uploads/a%2Fb%20c/content');
        });

        it('deve lançar erro quando o ID estiver vazio', () => {
            expect(() => buildUploadContentUrl('')).toThrow('ID do upload inválido');
            expect(() => buildUploadContentUrl('   ')).toThrow('ID do upload inválido');
        });
    });
});
