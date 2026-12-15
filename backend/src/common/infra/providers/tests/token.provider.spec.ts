import { env } from '@/env';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { JsonWebTokenProvider } from '../token.provider';

describe('[UNIT TEST]: JsonWebTokenProvider (Claims iss/aud e Isolamento por Propósito)', () => {
    const provider = new JsonWebTokenProvider();

    it('deve assinar e validar accessToken com issuer e audience configurados no ambiente', () => {
        const token = provider.generate('user-123', 'session-456');
        const decodedRaw = jwt.decode(token) as jwt.JwtPayload;

        expect(decodedRaw.iss).toBe(env.JWT_ISSUER);
        expect(decodedRaw.aud).toBe(env.JWT_AUDIENCE);
        expect(decodedRaw.sub).toBe('user-123');
        expect(decodedRaw.sid).toBe('session-456');

        const verified = provider.verify(token);
        expect(verified.sub).toBe('user-123');
        expect(verified.sid).toBe('session-456');
        expect(typeof verified.iatMs).toBe('number');
    });

    it('SEGURANÇA: deve rejeitar accessToken assinado com o mesmo JWT_SECRET mas sem iss/aud ou com iss/aud divergentes', () => {
        const withoutClaims = jwt.sign({ sub: 'user-123' }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '15m' });
        const wrongIssuer = jwt.sign({ sub: 'user-123' }, env.JWT_SECRET, {
            algorithm: 'HS256',
            expiresIn: '15m',
            issuer: 'outro-servico',
            audience: env.JWT_AUDIENCE,
        });
        const wrongAudience = jwt.sign({ sub: 'user-123' }, env.JWT_SECRET, {
            algorithm: 'HS256',
            expiresIn: '15m',
            issuer: env.JWT_ISSUER,
            audience: `${env.JWT_AUDIENCE}:password-reset`,
        });

        expect(() => provider.verify(withoutClaims)).toThrow();
        expect(() => provider.verify(wrongIssuer)).toThrow();
        expect(() => provider.verify(wrongAudience)).toThrow();
    });

    it('SEGURANÇA: deve isolar audience entre password-reset, email-confirmation e accessToken', () => {
        const passwordHash = '$argon2id$v=19$m=19456,t=2,p=1$salt$hash';
        const lastLoginAt = new Date('2026-06-01T10:00:00.000Z');
        const email = 'ana@vertice.com';
        const tokensRevokedAt = new Date('2026-05-01T10:00:00.000Z');

        const resetToken = provider.generatePasswordResetToken('user-123', passwordHash, lastLoginAt, email, tokensRevokedAt);
        const confirmToken = provider.generateEmailConfirmationToken('user-123', email, false);

        const decodedReset = jwt.decode(resetToken) as jwt.JwtPayload;
        const decodedConfirm = jwt.decode(confirmToken) as jwt.JwtPayload;

        expect(decodedReset.iss).toBe(env.JWT_ISSUER);
        expect(decodedReset.aud).toBe(`${env.JWT_AUDIENCE}:password-reset`);
        expect(decodedConfirm.iss).toBe(env.JWT_ISSUER);
        expect(decodedConfirm.aud).toBe(`${env.JWT_AUDIENCE}:email-confirmation`);

        expect(provider.verifyPasswordResetToken(resetToken, passwordHash, lastLoginAt, 'ANA@vertice.com', tokensRevokedAt).sub).toBe('user-123');
        expect(provider.verifyEmailConfirmationToken(confirmToken, 'ANA@vertice.com', false)).toMatchObject({
            sub: 'user-123',
            email: 'ana@vertice.com',
            purpose: 'email-confirmation',
        });

        // Token de reset ou confirmação nunca pode ser aceito como accessToken
        expect(() => provider.verify(resetToken)).toThrow();
        expect(() => provider.verify(confirmToken)).toThrow();

        // Token de reset assinado sem audience de reset é rejeitado mesmo com a chave dinâmica correta
        const dynamicSecret = `${env.JWT_SECRET}-${passwordHash}-${lastLoginAt.getTime()}-${email}-${tokensRevokedAt.getTime()}`;
        const forgedResetWithAccessAud = jwt.sign({ sub: 'user-123' }, dynamicSecret, {
            algorithm: 'HS256',
            expiresIn: '30m',
            issuer: env.JWT_ISSUER,
            audience: env.JWT_AUDIENCE,
        });
        expect(() => provider.verifyPasswordResetToken(forgedResetWithAccessAud, passwordHash, lastLoginAt, email, tokensRevokedAt)).toThrow();
    });

    it('🔒 CRÍTICO (Anti-Account Takeover): resetPasswordToken deve ser invalidado se o e-mail mudar ou se tokensRevokedAt avançar', () => {
        const passwordHash = '$argon2id$v=19$m=19456,t=2,p=1$salt$hash';
        const lastLoginAt = new Date('2026-06-01T10:00:00.000Z');
        const oldEmail = 'comprometido@vertice.com';

        const resetToken = provider.generatePasswordResetToken('user-123', passwordHash, lastLoginAt, oldEmail, null);

        // Troca de e-mail invalida imediatamente o link anterior
        expect(() => provider.verifyPasswordResetToken(resetToken, passwordHash, lastLoginAt, 'novo@vertice.com', null)).toThrow();

        // Revogação global (logout-all / suspensão) também invalida o link anterior
        expect(() => provider.verifyPasswordResetToken(resetToken, passwordHash, lastLoginAt, oldEmail, new Date('2026-06-02T10:00:00.000Z'))).toThrow();
    });
});
