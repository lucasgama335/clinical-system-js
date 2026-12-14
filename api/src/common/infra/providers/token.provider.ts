import { env } from '@/env';
import jwt, { SignOptions } from 'jsonwebtoken';

export interface ITokenProvider {
    generate(userId: string, sessionId?: string): string;
    generatePasswordResetToken(userId: string, passwordHash: string, lastLoginAt: Date | null, email: string, tokensRevokedAt: Date | null): string;
    generateEmailConfirmationToken(userId: string, email: string, isEmailConfirmed: boolean): string;
    verify(token: string): { sub: string; sid?: string; iatMs?: number };
    verifyPasswordResetToken(token: string, passwordHash: string, lastLoginAt: Date | null, email: string, tokensRevokedAt: Date | null): { sub: string };
    verifyEmailConfirmationToken(token: string, email: string, isEmailConfirmed: boolean): { sub: string; email?: string; purpose?: string };
    decode(token: string): { sub: string; sid?: string; email?: string; purpose?: string } | null;
}

export class JsonWebTokenProvider implements ITokenProvider {
    private get passwordResetAudience(): string {
        return `${env.JWT_AUDIENCE}:password-reset`;
    }

    private get emailConfirmationAudience(): string {
        return `${env.JWT_AUDIENCE}:email-confirmation`;
    }

    private buildPasswordResetSecret(passwordHash: string, lastLoginAt: Date | null, email: string, tokensRevokedAt: Date | null): string {
        const loginTimestamp = lastLoginAt ? lastLoginAt.getTime() : 0;
        const normalizedEmail = email.trim().toLowerCase();
        const revokedTimestamp = tokensRevokedAt ? tokensRevokedAt.getTime() : 0;
        // Vincula o link de reset ao estado completo de credenciais/sessão:
        // troca de senha, novo login, alteração de e-mail ou revogação global invalidam tokens antigos.
        return `${env.JWT_SECRET}-${passwordHash}-${loginTimestamp}-${normalizedEmail}-${revokedTimestamp}`;
    }

    generate(userId: string, sessionId?: string): string {
        const iatMs = Date.now();
        const payload = sessionId ? { sub: userId, sid: sessionId, iatMs } : { sub: userId, iatMs };
        return jwt.sign(payload, env.JWT_SECRET, {
            expiresIn: env.ACCESS_TOKEN_EXPIRES_AT as SignOptions['expiresIn'],
            algorithm: 'HS256',
            issuer: env.JWT_ISSUER,
            audience: env.JWT_AUDIENCE,
        });
    }

    generatePasswordResetToken(userId: string, passwordHash: string, lastLoginAt: Date | null, email: string, tokensRevokedAt: Date | null): string {
        const dynamicSecret = this.buildPasswordResetSecret(passwordHash, lastLoginAt, email, tokensRevokedAt);

        return jwt.sign({ sub: userId }, dynamicSecret, {
            expiresIn: env.RESET_PASSWORD_TOKEN_EXPIRES_AT as SignOptions['expiresIn'],
            algorithm: 'HS256',
            issuer: env.JWT_ISSUER,
            audience: this.passwordResetAudience,
        });
    }

    generateEmailConfirmationToken(userId: string, email: string, isEmailConfirmed: boolean): string {
        const normalizedEmail = email.trim().toLowerCase();
        // Vincula a assinatura ao endereço atual: se o e-mail mudar antes da confirmação, o link antigo é invalidado.
        const dynamicSecret = `${env.JWT_SECRET}-${normalizedEmail}-${isEmailConfirmed}`;

        return jwt.sign({ sub: userId, email: normalizedEmail, purpose: 'email-confirmation' }, dynamicSecret, {
            expiresIn: env.CONFIRM_EMAIL_TOKEN_EXPIRES_AT as SignOptions['expiresIn'],
            algorithm: 'HS256',
            issuer: env.JWT_ISSUER,
            audience: this.emailConfirmationAudience,
        });
    }

    verify(token: string): { sub: string; sid?: string; iatMs?: number } {
        const decoded = jwt.verify(token, env.JWT_SECRET, {
            algorithms: ['HS256'],
            issuer: env.JWT_ISSUER,
            audience: env.JWT_AUDIENCE,
        });
        return decoded as { sub: string; sid?: string; iatMs?: number };
    }

    verifyPasswordResetToken(token: string, passwordHash: string, lastLoginAt: Date | null, email: string, tokensRevokedAt: Date | null): { sub: string } {
        const dynamicSecret = this.buildPasswordResetSecret(passwordHash, lastLoginAt, email, tokensRevokedAt);

        const decoded = jwt.verify(token, dynamicSecret, {
            algorithms: ['HS256'],
            issuer: env.JWT_ISSUER,
            audience: this.passwordResetAudience,
        });
        return decoded as { sub: string };
    }

    verifyEmailConfirmationToken(token: string, email: string, isEmailConfirmed: boolean): { sub: string; email?: string; purpose?: string } {
        const normalizedEmail = email.trim().toLowerCase();
        const dynamicSecret = `${env.JWT_SECRET}-${normalizedEmail}-${isEmailConfirmed}`;
        const decoded = jwt.verify(token, dynamicSecret, {
            algorithms: ['HS256'],
            issuer: env.JWT_ISSUER,
            audience: this.emailConfirmationAudience,
        });
        return decoded as { sub: string; email?: string; purpose?: string };
    }

    decode(token: string): { sub: string; sid?: string; email?: string; purpose?: string } | null {
        const decoded = jwt.decode(token);
        if (!decoded || typeof decoded === 'string') {
            return null;
        }
        return decoded as { sub: string; sid?: string; email?: string; purpose?: string };
    }
}
