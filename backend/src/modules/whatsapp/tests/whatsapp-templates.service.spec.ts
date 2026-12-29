import { noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { describe, expect, it, vi } from 'vitest';
import type {
    CreateWhatsappTemplateInput,
    IWhatsappTemplatesRepository,
    UpdateWhatsappTemplateInput,
    WhatsappTemplate,
} from '../repositories/whatsapp-templates.repository';
import type { IWhatsappAutomationRulesRepository } from '../repositories/whatsapp-automation-rules.repository';
import type { IWhatsappSessionsRepository, WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import { WhatsappTemplatesService } from '../services/whatsapp-templates.service';

function makeTemplate(overrides: Partial<WhatsappTemplate> = {}): WhatsappTemplate {
    const now = new Date('2026-12-28T12:00:00.000Z');
    return {
        id: 'template-1',
        slug: 'lembrete',
        name: 'Lembrete',
        category: 'alert',
        variants: ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'],
        guardianVariants: [],
        emailSubject: null,
        emailHtmlBody: null,
        isActive: true,
        isSystem: false,
        createdById: 'actor-1',
        updatedById: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

function makeService(initial: WhatsappTemplate[] = []) {
    const templates = [...initial];
    const templatesRepository: IWhatsappTemplatesRepository = {
        findAll: vi.fn(async () => templates),
        findById: vi.fn(async (id) => templates.find((template) => template.id === id) ?? null),
        findBySlug: vi.fn(async (slug) => templates.find((template) => template.slug === slug) ?? null),
        create: vi.fn(async (data: CreateWhatsappTemplateInput) => {
            const created = makeTemplate({
                id: `template-${templates.length + 1}`,
                slug: data.slug,
                name: data.name,
                category: data.category,
                variants: data.variants,
                guardianVariants: data.guardianVariants ?? [],
                emailSubject: data.emailSubject ?? null,
                emailHtmlBody: data.emailHtmlBody ?? null,
                isActive: data.isActive ?? true,
            });
            templates.push(created);
            return created;
        }),
        update: vi.fn(async (id: string, data: UpdateWhatsappTemplateInput) => {
            const index = templates.findIndex((template) => template.id === id);
            if (index < 0) return null;
            templates[index] = { ...templates[index], ...data, updatedAt: new Date() } as WhatsappTemplate;
            return templates[index];
        }),
        delete: vi.fn(async () => true),
    };
    const rulesRepository = { findAll: vi.fn(async () => []) } as unknown as IWhatsappAutomationRulesRepository;
    const sessionsRepository = {
        findBySessionKey: vi.fn(
            async () =>
                ({
                    footerText: 'Você recebeu porque é paciente da clínica.',
                    clinicDisplayName: 'Clínica Exemplo',
                }) as unknown as WhatsappSession,
        ),
    } as unknown as IWhatsappSessionsRepository;
    const service = new WhatsappTemplatesService(templatesRepository, rulesRepository, noopAuditLogger, sessionsRepository);
    return { service, templates, templatesRepository };
}

const validVariants = ['Oi {{primeiro_nome}}', 'Olá {{primeiro_nome}}'];

describe('[UNIT TEST]: Serviço de templates do WhatsApp (e-mail alternativo)', () => {
    it('sanitiza o corpo HTML do e-mail ao criar, mantendo apenas HTML permitido e placeholders', async () => {
        const { service } = makeService();

        const created = await service.create(
            {
                slug: 'lembrete-sanitizado',
                name: 'Lembrete sanitizado',
                category: 'alert',
                variants: validVariants,
                guardianVariants: [],
                emailSubject: 'Olá, {{primeiro_nome}}',
                emailHtmlBody: '<p>Oi, {{primeiro_nome}}!</p><script>alert(1)</script><a href="javascript:alert(1)">X</a>',
                isActive: true,
            },
            'actor-1',
        );

        expect(created.emailHtmlBody).toBe('<p>Oi, {{primeiro_nome}}!</p><a>X</a>');
        expect(created.emailHtmlBody).not.toContain('script');
        expect(created.emailHtmlBody).not.toContain('javascript:');
    });

    it('rejeita corpo HTML que fica vazio após a sanitização quando há assunto de e-mail', async () => {
        const { service } = makeService();

        await expect(
            service.create(
                {
                    slug: 'lembrete-invalido',
                    name: 'Lembrete inválido',
                    category: 'alert',
                    variants: validVariants,
                    guardianVariants: [],
                    emailSubject: 'Assunto',
                    emailHtmlBody: '<script>alert(1)</script>',
                    isActive: true,
                },
                'actor-1',
            ),
        ).rejects.toThrow('informe assunto e corpo HTML juntos');
    });

    it('sanitiza o corpo HTML ao atualizar e preserva o fragmento existente quando o campo não é enviado', async () => {
        const existing = makeTemplate({ emailSubject: 'Assunto', emailHtmlBody: '<p>Oi {{primeiro_nome}}</p>' });
        const { service } = makeService([existing]);

        const renamed = await service.update(existing.id, { name: 'Novo nome' }, 'actor-1');
        expect(renamed.emailHtmlBody).toBe('<p>Oi {{primeiro_nome}}</p>');

        const updated = await service.update(existing.id, { emailHtmlBody: '<p>Atualizado {{primeiro_nome}}</p><img src=x onerror=alert(1)>' }, 'actor-1');
        expect(updated.emailHtmlBody).toBe('<p>Atualizado {{primeiro_nome}}</p>');
    });

    it('pré-visualiza com fragmento sanitizado e e-mail completo no layout compartilhado para iframe sandbox', async () => {
        const existing = makeTemplate({
            emailSubject: 'Consulta de {{primeiro_nome}} em {{data}}',
            emailHtmlBody: '<p>Olá, {{primeiro_nome}}!</p><p><a href="{{link_avaliacao}}">Avaliar atendimento</a></p><script>alert(1)</script>',
        });
        const { service } = makeService([existing]);

        const result = await service.preview(existing.id);

        expect(result.preview.emailSubject).toBe('Consulta de Maria em 25/12/2026');
        expect(result.preview.emailHtmlBody).toContain('Olá, Maria!');
        expect(result.preview.emailHtmlBody).toContain('https://g.page/r/exemplo-de-avaliacao/review');
        expect(result.preview.emailHtmlBody).not.toContain('script');
        expect(result.preview.emailHtml).toMatch(/^<!doctype html>/i);
        expect(result.preview.emailHtml).toContain('Clínica Exemplo');
        expect(result.preview.emailHtml).toContain('Você recebeu porque é paciente da clínica.');
        expect(result.preview.emailHtml).toContain('https://g.page/r/exemplo-de-avaliacao/review');
    });

    it('retorna emailHtml nulo quando o template não possui versão por e-mail', async () => {
        const existing = makeTemplate();
        const { service } = makeService([existing]);

        const result = await service.preview(existing.id);

        expect(result.preview.emailSubject).toBeNull();
        expect(result.preview.emailHtmlBody).toBeNull();
        expect(result.preview.emailHtml).toBeNull();
    });

    it('valida usando o corpo HTML sanitizado', () => {
        const { service } = makeService();

        const result = service.validate({
            variants: validVariants,
            guardianVariants: [],
            emailSubject: 'Assunto',
            emailHtmlBody: '<script>alert(1)</script>',
        });

        expect(result.errors).toContain('Fallback por e-mail: informe assunto e corpo HTML juntos, ou deixe ambos vazios.');
    });
});
