import { escapeHtml } from '@/common/utils/escape-html';

export function buildConfirmationEmailHtml(user: { firstName: string; lastName: string }, confirmationUrl: string): string {
    const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
    return `
                <p>Olá, ${safeName}!</p>
                <p>Confirme seu e-mail clicando no botão abaixo:</p>
                <a href="${confirmationUrl}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Confirmar E-mail</a>
                <p>Se você não solicitou esta confirmação, ignore este email.</p>
            `;
}

export function buildEmailChangedSecurityNoticeHtml(target: { newEmail: string; firstName: string; lastName: string }): string {
    const safeName = `${escapeHtml(target.firstName)} ${escapeHtml(target.lastName)}`.trim();
    const safeNewEmail = escapeHtml(target.newEmail);
    return `
                <p>Olá, ${safeName}!</p>
                <p>O endereço de e-mail vinculado à sua conta foi alterado para <strong>${safeNewEmail}</strong> e todas as suas sessões ativas foram encerradas.</p>
                <p>Se você não reconhece esta alteração, entre em contato imediatamente com o administrador do sistema.</p>
            `;
}
