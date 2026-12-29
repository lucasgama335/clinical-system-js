import { describe, expect, it } from 'vitest';
import { getSystemTemplateSyncUpdate } from '../seed-whatsapp.service';

const definition = {
    slug: 'lembrete-sistema',
    name: 'Lembrete atualizado',
    category: 'alert' as const,
    variants: ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'],
    guardianVariants: ['Oi responsável de {{primeiro_nome}}'],
    emailSubject: 'Lembrete para {{primeiro_nome}}',
    emailHtmlBody: '<p>Oi {{primeiro_nome}}</p><script>alert(1)</script>',
};

describe('[UNIT TEST]: Seed dos templates padrão do WhatsApp', () => {
    it('sincroniza template de sistema quando o conteúdo difere e sanitiza o HTML de e-mail', () => {
        const update = getSystemTemplateSyncUpdate(
            {
                name: 'Lembrete antigo',
                category: 'alert',
                variants: ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'],
                guardianVariants: ['Oi responsável de {{primeiro_nome}}'],
                emailSubject: 'Lembrete para {{primeiro_nome}}',
                emailHtmlBody: '<p>Oi {{primeiro_nome}}</p>',
            },
            definition,
        );

        expect(update).toEqual({
            name: 'Lembrete atualizado',
            category: 'alert',
            variants: ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'],
            guardianVariants: ['Oi responsável de {{primeiro_nome}}'],
            emailSubject: 'Lembrete para {{primeiro_nome}}',
            emailHtmlBody: '<p>Oi {{primeiro_nome}}</p>',
        });
    });

    it('não gera atualização quando o template de sistema já está igual à definição atual', () => {
        const existing = getSystemTemplateSyncUpdate(
            {
                name: 'Lembrete antigo',
                category: 'alert',
                variants: [],
                guardianVariants: [],
                emailSubject: null,
                emailHtmlBody: null,
            },
            definition,
        )!;

        expect(getSystemTemplateSyncUpdate(existing, definition)).toBeNull();
    });

    it('remove assunto quando o corpo HTML do template de sistema fica vazio após a sanitização', () => {
        const update = getSystemTemplateSyncUpdate(
            {
                name: 'Lembrete atualizado',
                category: 'alert',
                variants: ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'],
                guardianVariants: ['Oi responsável de {{primeiro_nome}}'],
                emailSubject: 'Assunto antigo',
                emailHtmlBody: null,
            },
            { ...definition, emailHtmlBody: '<script>alert(1)</script>' },
        );

        expect(update?.emailHtmlBody).toBeNull();
        expect(update?.emailSubject).toBeNull();
    });
});
