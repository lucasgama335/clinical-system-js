import { AppError } from '@/common/exceptions/AppError';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { TransactionClient } from '@/database';
import { env } from '@/env';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserEmailConfirmationProvider } from '../providers/email-confirmation-cache.provider';
import { IUsersRepository } from '../repositories/users.repository';

export interface UserEmailVerificationServiceDeps {
    userRepository: IUsersRepository;
    tokenProvider: ITokenProvider;
    mailProvider: IMailProvider;
    userEmailConfirmationProvider?: IUserEmailConfirmationProvider;
    auditLogger: IAuditLogger;
}

export class UserEmailVerificationService {
    constructor(private readonly deps: UserEmailVerificationServiceDeps) {}

    async sendConfirmationEmail(user: { email: string; firstName: string; lastName: string }, token: string, logTag: string, tx?: TransactionClient): Promise<void> {
        const confirmationUrl = `${env.FRONTEND_URL}/confirmar-email?token=${token}`;
        if (env.NODE_ENV === 'development') {
            console.log(`📧 [${logTag}]: ${confirmationUrl}`);
        }
        const template = {
            name: 'user-email-confirmation' as const,
            data: {
                name: `${user.firstName} ${user.lastName}`.trim(),
                confirmationUrl,
            },
        };
        if (tx) {
            await this.deps.mailProvider.sendMail(user.email, 'Confirmação de E-mail', undefined, { tx, template });
        } else {
            await this.deps.mailProvider.sendMail(user.email, 'Confirmação de E-mail', undefined, { template });
        }
    }

    async sendEmailChangedSecurityNotice(target: { previousEmail: string; newEmail: string; firstName: string; lastName: string }, tx?: TransactionClient): Promise<void> {
        const template = {
            name: 'user-email-changed' as const,
            data: {
                name: `${target.firstName} ${target.lastName}`.trim(),
                newEmail: target.newEmail,
            },
        };
        if (tx) {
            await this.deps.mailProvider.sendMail(target.previousEmail, 'Alerta de Segurança — E-mail da conta alterado', undefined, { tx, template });
        } else {
            await this.deps.mailProvider.sendMail(target.previousEmail, 'Alerta de Segurança — E-mail da conta alterado', undefined, { template });
        }
    }

    async confirmEmail(confirmEmailToken: string): Promise<void> {
        const decoded = this.deps.tokenProvider.decode(confirmEmailToken);
        if (!decoded || !decoded.sub || typeof decoded.sub !== 'string') {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        const user = await this.deps.userRepository.findById(decoded.sub);
        if (!user) {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        let verified: { sub?: string; email?: string; purpose?: string };
        try {
            verified = this.deps.tokenProvider.verifyEmailConfirmationToken(confirmEmailToken, user.email, false);
        } catch {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        if (!verified || verified.sub !== user.id || verified.purpose !== 'email-confirmation' || verified.email !== user.email.trim().toLowerCase()) {
            throw new AppError('Token de confirmação de e-mail inválido.', 400);
        }
        if (!user.isActive) {
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }
        if (user.isEmailConfirmed) {
            throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
        }
        const confirmed = await this.deps.userRepository.confirmEmail(user.id, user.email);
        if (!confirmed) {
            const latestUser = await this.deps.userRepository.findById(user.id);
            if (!latestUser || latestUser.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
                throw new AppError('Token de confirmação inválido ou expirado.', 401);
            }
            if (!latestUser.isActive) {
                throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
            }
            if (latestUser.isEmailConfirmed) {
                throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
            }
            throw new AppError('Não foi possível confirmar o e-mail. Tente novamente.', 409);
        }
        if (this.deps.userEmailConfirmationProvider) {
            await this.deps.userEmailConfirmationProvider.invalidate(user.id);
        }
        await this.deps.auditLogger.recordBestEffort({
            actorId: user.id,
            action: AUDIT_ACTIONS.USER_EMAIL_CONFIRMED,
            entityType: 'user',
            entityId: user.id,
            subjectId: user.id,
        });
    }

    async resendConfirmEmail(userId: string): Promise<void> {
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (user.isEmailConfirmed) {
            throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
        }
        const resendToken = this.deps.tokenProvider.generateEmailConfirmationToken(user.id, user.email, false);
        await this.sendConfirmationEmail(user, resendToken, 'RESEND CONFIRM EMAIL - LINK');
    }
}
