import { escapeHtml } from '@/common/utils/escape-html';
import { renderMailLayout, type MailLayoutOptions } from './mail-layout';

export interface MailTemplateDataMap {
    'auth-reset-password': { name: string; resetUrl: string };
    'auth-two-factor-lockout': { name: string; ipAddress: string };
    'user-email-confirmation': { name: string; confirmationUrl: string };
    'user-email-changed': { name: string; newEmail: string };
}

export type MailTemplateName = keyof MailTemplateDataMap;

export type MailTemplatePayload = {
    [K in MailTemplateName]: {
        name: K;
        data: MailTemplateDataMap[K];
    };
}[MailTemplateName];

function buildTemplate(template: MailTemplatePayload): {
    contentHtml: string;
    layout: Omit<MailLayoutOptions, 'contentHtml'>;
} {
    switch (template.name) {
        case 'auth-reset-password': {
            const name = typeof template.data.name === 'string' ? template.data.name.trim() : '';
            const resetUrl = typeof template.data.resetUrl === 'string' ? template.data.resetUrl.trim() : '';
            return {
                contentHtml: `<p>Olá, ${escapeHtml(name)}!</p><p>Você solicitou a recuperação de sua senha. Use o botão abaixo para criar uma nova senha com segurança.</p><p>Se você não solicitou esta recuperação, ignore este e-mail.</p>`,
                layout: {
                    heading: 'Recuperação de senha',
                    preheader: 'Crie uma nova senha para sua conta.',
                    cta: { label: 'Criar nova senha', url: resetUrl },
                },
            };
        }
        case 'auth-two-factor-lockout': {
            const name = typeof template.data.name === 'string' ? template.data.name.trim() : '';
            const ipAddress = typeof template.data.ipAddress === 'string' ? template.data.ipAddress.trim() : '';
            return {
                contentHtml: `<p>Olá, ${escapeHtml(name)}!</p><p>Detectamos múltiplas tentativas inválidas de código de verificação em dois fatores (2FA) na sua conta após a validação da sua senha (último IP: <strong>${escapeHtml(ipAddress)}</strong>).</p><p>Por segurança, a verificação em dois fatores foi temporariamente bloqueada por 30 minutos.</p><p>Se não foi você, recomendamos alterar sua senha imediatamente e encerrar todas as sessões ativas.</p>`,
                layout: {
                    heading: 'Alerta de segurança',
                    preheader: 'Verificação em dois fatores temporariamente bloqueada.',
                },
            };
        }
        case 'user-email-confirmation': {
            const name = typeof template.data.name === 'string' ? template.data.name.trim() : '';
            const confirmationUrl = typeof template.data.confirmationUrl === 'string' ? template.data.confirmationUrl.trim() : '';
            return {
                contentHtml: `<p>Olá, ${escapeHtml(name)}!</p><p>Confirme seu e-mail usando o botão abaixo para ativar todos os recursos da sua conta.</p><p>Se você não solicitou esta confirmação, ignore este e-mail.</p>`,
                layout: {
                    heading: 'Confirme seu e-mail',
                    preheader: 'Ative seu endereço de e-mail.',
                    cta: { label: 'Confirmar e-mail', url: confirmationUrl },
                },
            };
        }
        case 'user-email-changed': {
            const name = typeof template.data.name === 'string' ? template.data.name.trim() : '';
            const newEmail = typeof template.data.newEmail === 'string' ? template.data.newEmail.trim() : '';
            return {
                contentHtml: `<p>Olá, ${escapeHtml(name)}!</p><p>O endereço de e-mail vinculado à sua conta foi alterado para <strong>${escapeHtml(newEmail)}</strong> e todas as suas sessões ativas foram encerradas.</p><p>Se você não reconhece esta alteração, entre em contato imediatamente com o administrador do sistema.</p>`,
                layout: {
                    heading: 'E-mail da conta alterado',
                    preheader: 'O endereço de e-mail da sua conta foi atualizado.',
                },
            };
        }
        default: {
            throw new Error(`Template de e-mail desconhecido: ${String((template as { name?: unknown })?.name)}`);
        }
    }
}

/**
 * Renderiza um template transacional nomeado no layout compartilhado do sistema.
 * Deve ser chamado no worker de e-mail dedicado (ou no preview da API).
 */
export async function renderMailTemplate(template: MailTemplatePayload): Promise<string> {
    if (!template || typeof template.name !== 'string' || !template.data || typeof template.data !== 'object') {
        throw new Error('Payload de template de e-mail inválido.');
    }

    const built = buildTemplate(template);
    return renderMailLayout({ ...built.layout, contentHtml: built.contentHtml });
}
