import { escapeHtml } from '@/common/utils/escape-html';

export function buildResetPasswordEmailHtml(user: { firstName: string; lastName: string }, resetUrl: string): string {
    const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
    return `
                <p>Olá, ${safeName}!</p>
                <p>Você solicitou a recuperação de sua senha. Clique no botão abaixo para criar uma nova senha:</p>
                <a href="${resetUrl}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Criar Nova Senha</a>
                <p>Se você não solicitou esta recuperação, ignore este email.</p>
            `;
}

export function buildTwoFactorLockoutAlertEmailHtml(user: { firstName: string; lastName: string }, ipAddress: string): string {
    const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
    const safeIp = escapeHtml(ipAddress);
    return `
                    <p>Olá, ${safeName}!</p>
                    <p>Detectamos múltiplas tentativas inválidas de código de verificação em dois fatores (2FA) na sua conta após a validação da sua senha (último IP: <strong>${safeIp}</strong>).</p>
                    <p>Por segurança, a verificação em dois fatores foi temporariamente bloqueada por 30 minutos.</p>
                    <p>Se não foi você, recomendamos alterar sua senha imediatamente e encerrar todas as sessões ativas.</p>
                `;
}
