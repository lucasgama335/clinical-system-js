import { htmlToPlainText, IMailProvider, MailProvider } from '@/common/infra/providers/mail.provider';
import { OutboxMailProvider } from '@/common/infra/providers/outbox-mail.provider';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { calculateBackoffDelayMs, startMailOutboxWorker } from '../mail-outbox.worker';
import { createMailPayloadCrypto, decryptMailPayload, encryptMailPayload } from '../mail-payload.crypto';
import { InMemoryMailOutboxRepository } from './repositories/in-memory-mail-outbox.repository';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
    captureMessage: vi.fn(),
}));

describe('[UNIT TEST]: Fila de E-mails (PostgreSQL Transactional Outbox)', () => {
    let outboxRepo: InMemoryMailOutboxRepository;
    let mockSmtp: {
        sendMail: Mock<IMailProvider['sendMail']>;
        checkConnection: Mock<MailProvider['checkConnection']>;
        close: Mock<MailProvider['close']>;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        outboxRepo = new InMemoryMailOutboxRepository();
        mockSmtp = {
            sendMail: vi.fn<IMailProvider['sendMail']>().mockResolvedValue(undefined),
            checkConnection: vi.fn<MailProvider['checkConnection']>().mockResolvedValue(true),
            close: vi.fn<MailProvider['close']>(),
        };
    });

    it('OutboxMailProvider deve criptografar o payload, gravar na outbox e acionar wakeUp', async () => {
        const wakeUpSpy = vi.fn();
        const provider = new OutboxMailProvider(outboxRepo);
        provider.setOnEnqueuedListener(wakeUpSpy);

        await provider.sendMail('paciente@clinica.com', 'Confirmação', '<p>Olá</p>');

        expect(outboxRepo.items).toHaveLength(1);
        expect(outboxRepo.items[0].status).toBe('pending');
        expect(outboxRepo.items[0].encryptedPayload).not.toContain('paciente@clinica.com');
        expect(wakeUpSpy).toHaveBeenCalledOnce();
    });

    it('Worker deve entregar e-mail via SMTP, marcar como sent e limpar encryptedPayload (LGPD)', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Recuperação', '<a href="https://app.vertice.com">Redefinir</a>');

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        const processed = await worker.processBatch();
        await worker.stop();

        expect(processed).toBe(1);
        expect(mockSmtp.sendMail).toHaveBeenCalledWith('user@vertice.com', 'Recuperação', expect.stringContaining('Redefinir'), {
            text: undefined,
            replyTo: undefined,
        });
        const sentHtml = mockSmtp.sendMail.mock.calls[0]?.[2] as string;
        expect(sentHtml).toMatch(/^<!doctype html>/i);
        expect(sentHtml).toContain('https://app.vertice.com');
        expect(outboxRepo.items[0].status).toBe('sent');
        expect(outboxRepo.items[0].sentAt).toBeInstanceOf(Date);
        expect(outboxRepo.items[0].encryptedPayload).toBeNull();
    });

    it('Worker deve renderizar template transacional, suportar html completo e sanitizar body legado no layout MJML', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Recuperação de Senha', undefined, {
            template: {
                name: 'auth-reset-password',
                data: { name: '<script>Hack</script> Silva', resetUrl: 'https://app.vertice.com/recuperar-senha?token=abc' },
            },
        });
        await provider.sendMail('user2@vertice.com', 'Documento pronto', undefined, {
            html: '<!doctype html><html><body><p>Pronto</p></body></html>',
        });
        await provider.sendMail('user3@vertice.com', 'Legado', '<p>Oi</p><script>alert(1)</script>');

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000, batchSize: 10 });
        const processed = await worker.processBatch();
        await worker.stop();

        expect(processed).toBe(3);
        const calls = mockSmtp.sendMail.mock.calls;
        const templateHtml = calls.find((call) => call[0] === 'user@vertice.com')?.[2] as string;
        const fullHtml = calls.find((call) => call[0] === 'user2@vertice.com')?.[2] as string;
        const legacyHtml = calls.find((call) => call[0] === 'user3@vertice.com')?.[2] as string;

        expect(templateHtml).toMatch(/^<!doctype html>/i);
        expect(templateHtml).toContain('&lt;script&gt;Hack&lt;/script&gt; Silva');
        expect(templateHtml).toContain('Criar nova senha');
        expect(fullHtml).toBe('<!doctype html><html><body><p>Pronto</p></body></html>');
        expect(legacyHtml).toMatch(/^<!doctype html>/i);
        expect(legacyHtml).toContain('Oi');
        expect(legacyHtml).not.toContain('<script');
    });

    it('Worker deve mover para dead um job cujo template nomeado é desconhecido sem chamar SMTP', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Inválido', undefined, {
            template: { name: 'template-inexistente', data: {} } as never,
            maxAttempts: 1,
        });

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        await worker.processBatch();
        await worker.stop();

        expect(mockSmtp.sendMail).not.toHaveBeenCalled();
        expect(outboxRepo.items[0].status).toBe('dead');
        expect(outboxRepo.items[0].lastError).toContain('Template de e-mail desconhecido');
    });

    it('CONCORRÊNCIA (Fencing Token em containers PID 1): deve gerar workerId único por inicialização e respeitar o limite de 120 caracteres da coluna locked_by', async () => {
        const claimSpy = vi.spyOn(outboxRepo, 'claimBatch');

        const workerA = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        const workerB = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        const workerOversized = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            workerId: 'w'.repeat(200),
        });

        try {
            await workerA.processBatch();
            await workerB.processBatch();
            await workerOversized.processBatch();
        } finally {
            await Promise.all([workerA.stop(), workerB.stop(), workerOversized.stop()]);
        }

        const [workerIdA, workerIdB, workerIdOversized] = claimSpy.mock.calls.map((call) => call[0]);

        expect(workerIdA).toMatch(/^.+-\d+-[a-f0-9]{8}$/);
        expect(workerIdB).toMatch(/^.+-\d+-[a-f0-9]{8}$/);
        expect(workerIdA).not.toBe(workerIdB);
        expect(workerIdA.length).toBeLessThanOrEqual(120);
        expect(workerIdB.length).toBeLessThanOrEqual(120);
        expect(workerIdOversized).toHaveLength(120);
    });

    it('Worker deve reagendar com backoff em falha temporária e mover para dead ao atingir maxAttempts', async () => {
        mockSmtp.sendMail.mockRejectedValue(new Error('SMTP timeout'));
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Teste', '<p>Falha</p>', { maxAttempts: 2 });

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000, baseBackoffMs: 1_000 });

        // 1ª tentativa falha -> volta para pending com scheduledFor no futuro
        await worker.processBatch();
        expect(outboxRepo.items[0].status).toBe('pending');
        expect(outboxRepo.items[0].attempts).toBe(1);
        expect(outboxRepo.items[0].lastError).toBe('SMTP timeout');

        // Simula passagem do tempo de backoff e executa 2ª (última) tentativa -> dead
        outboxRepo.items[0].scheduledFor = new Date(Date.now() - 1000);
        await worker.processBatch();
        await worker.stop();

        expect(outboxRepo.items[0].status).toBe('dead');
        expect(outboxRepo.items[0].attempts).toBe(2);
    });

    it('🔒 LGPD (SMTP Error): deve redigir e-mail do destinatário em lastError, logger.error e Sentry em falhas SMTP', async () => {
        const smtpError = Object.assign(new Error('550 5.1.1 <vitima@clinica.com>: User unknown'), {
            code: 'EENVELOPE',
            responseCode: 550,
            command: 'RCPT TO',
        });
        mockSmtp.sendMail.mockRejectedValue(smtpError);

        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('vitima@clinica.com', 'Aviso', '<p>Olá</p>', { maxAttempts: 1 });

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        await worker.processBatch();
        await worker.stop();

        expect(outboxRepo.items[0].status).toBe('dead');
        expect(outboxRepo.items[0].lastError).toBe('550 5.1.1 <[REDACTED_EMAIL]>: User unknown');
        expect(outboxRepo.items[0].lastError).not.toContain('vitima@clinica.com');

        const capturedError = vi.mocked(Sentry.captureException).mock.calls[0]?.[0] as Error;
        expect(capturedError.message).toBe('550 5.1.1 <[REDACTED_EMAIL]>: User unknown');
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                extra: expect.objectContaining({
                    smtpCode: 'EENVELOPE',
                    smtpResponseCode: 550,
                    smtpCommand: 'RCPT TO',
                }),
            }),
        );
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({
                smtpCode: 'EENVELOPE',
                smtpResponseCode: 550,
                smtpCommand: 'RCPT TO',
            }),
            expect.stringContaining('dead-letter'),
        );
    });

    it('encryptMailPayload / decryptMailPayload e htmlToPlainText devem funcionar corretamente', () => {
        const encrypted = encryptMailPayload({ to: 'a@b.com', subject: 'Oi', body: '<p>Teste</p>' });
        expect(decryptMailPayload(encrypted)).toEqual({ to: 'a@b.com', subject: 'Oi', body: '<p>Teste</p>' });
        expect(decryptMailPayload(`${encrypted}corrompido`)).toBeNull();

        const plain = htmlToPlainText('<p>Olá!</p><a href="https://vertice.app/confirmar">Confirmar</a>');
        expect(plain).toContain('Confirmar (https://vertice.app/confirmar)');
        expect(calculateBackoffDelayMs(1, 5000)).toBe(5000);
        expect(calculateBackoffDelayMs(2, 5000)).toBe(15000);
    });

    it('OutboxMailProvider não deve chamar wakeUp quando enviado com tx ou scheduledFor futuro, mas deve acordar ao chamar notifyEnqueued()', async () => {
        const wakeUpSpy = vi.fn();
        const provider = new OutboxMailProvider(outboxRepo);
        provider.setOnEnqueuedListener(wakeUpSpy);

        const fakeTx = {} as Parameters<typeof provider.sendMail>[3] extends { tx?: infer T } ? T : never;
        await provider.sendMail('a@b.com', 'Tx', '<p>Oi</p>', { tx: fakeTx });
        await provider.sendMail('a@b.com', 'Futuro', '<p>Lembrete</p>', {
            scheduledFor: new Date(Date.now() + 60_000),
        });

        expect(wakeUpSpy).not.toHaveBeenCalled();

        provider.notifyEnqueued();
        expect(wakeUpSpy).toHaveBeenCalledOnce();
    });

    it('Worker deve mover payload corrompido/adulterado diretamente para dead sem tentar enviar via SMTP', async () => {
        await outboxRepo.enqueue({ encryptedPayload: 'payload-invalido-sem-tag' });

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, { pollIntervalMs: 60_000 });
        await worker.processBatch();
        await worker.stop();

        expect(mockSmtp.sendMail).not.toHaveBeenCalled();
        expect(outboxRepo.items[0].status).toBe('dead');
        expect(outboxRepo.items[0].lastError).toContain('descriptografar');
    });

    it('Worker deve recuperar jobs travados em processing via recoverStaleLocks (reagendando ou movendo para dead se esgotou maxAttempts)', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Travado Reenfileiravel', '<p>Recuperar</p>', { maxAttempts: 3 });
        await provider.sendMail('dead@vertice.com', 'Travado Esgotado', '<p>Dead</p>', { maxAttempts: 2 });

        const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);

        // Job 0: travado com attempts < maxAttempts -> volta para pending e é reprocessado
        outboxRepo.items[0].status = 'processing';
        outboxRepo.items[0].attempts = 1;
        outboxRepo.items[0].lockedAt = tenMinutesAgo;
        outboxRepo.items[0].lockedBy = 'dead-worker-999';

        // Job 1: travado com attempts >= maxAttempts -> vai direto para dead sem reenvio
        outboxRepo.items[1].status = 'processing';
        outboxRepo.items[1].attempts = 2;
        outboxRepo.items[1].lockedAt = tenMinutesAgo;
        outboxRepo.items[1].lockedBy = 'dead-worker-999';

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            staleLockMs: 5 * 60 * 1000,
            staleRecoveryIntervalMs: 0,
        });
        const processed = await worker.processBatch();
        await worker.stop();

        expect(processed).toBe(1);
        expect(mockSmtp.sendMail).toHaveBeenCalledOnce();
        expect(outboxRepo.items[0].status).toBe('sent');
        expect(outboxRepo.items[0].attempts).toBe(2);
        expect(outboxRepo.items[1].status).toBe('dead');
        expect(outboxRepo.items[1].lockedBy).toBeNull();
    });

    it('CONCORRÊNCIA (Fencing Token): worker atrasado que perdeu a lease NÃO deve sobrescrever job já finalizado por outro worker', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Lease Perdida', '<p>Olá</p>', { maxAttempts: 1 });

        mockSmtp.sendMail.mockImplementationOnce(async () => {
            // Simula outro worker assumindo e entregando o job enquanto este worker estava pausado
            outboxRepo.items[0].status = 'sent';
            outboxRepo.items[0].lockedBy = null;
            outboxRepo.items[0].encryptedPayload = null;
            throw new Error('SMTP timeout tardio');
        });

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            workerId: 'worker-lento-1',
        });
        await worker.processBatch();
        await worker.stop();

        expect(outboxRepo.items[0].status).toBe('sent');
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            expect.objectContaining({ jobId: outboxRepo.items[0].id, workerId: 'worker-lento-1' }),
            expect.stringContaining('Lease do job perdida'),
        );
    });

    it('Worker deve retentar markSent em falha transitória de banco sem acionar markFailed nem reenviar via SMTP', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Aviso', '<p>Olá</p>');

        const markFailedSpy = vi.spyOn(outboxRepo, 'markFailed');
        const originalMarkSent = outboxRepo.markSent.bind(outboxRepo);
        const markSentSpy = vi.spyOn(outboxRepo, 'markSent').mockRejectedValueOnce(new Error('DB transient error')).mockImplementationOnce(originalMarkSent);

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            markSentRetryDelayMs: 0,
        });
        await worker.processBatch();
        await worker.stop();

        expect(mockSmtp.sendMail).toHaveBeenCalledOnce();
        expect(markSentSpy).toHaveBeenCalledTimes(2);
        expect(markFailedSpy).not.toHaveBeenCalled();
        expect(outboxRepo.items[0].status).toBe('sent');
        expect(outboxRepo.items[0].encryptedPayload).toBeNull();
    });

    it('Worker nunca deve chamar markFailed quando o SMTP já entregou mas markSent esgota as retentativas', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        await provider.sendMail('user@vertice.com', 'Aviso', '<p>Olá</p>');

        const dbError = new Error('DB offline');
        const markFailedSpy = vi.spyOn(outboxRepo, 'markFailed');
        const markSentSpy = vi.spyOn(outboxRepo, 'markSent').mockRejectedValue(dbError);

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            markSentRetryDelayMs: 0,
        });
        await worker.processBatch();
        await worker.stop();

        expect(mockSmtp.sendMail).toHaveBeenCalledOnce();
        expect(markSentSpy).toHaveBeenCalledTimes(3);
        expect(markFailedSpy).not.toHaveBeenCalled();
        expect(Sentry.captureException).toHaveBeenCalledWith(
            dbError,
            expect.objectContaining({
                tags: { component: 'mail-outbox-worker', action: 'mark-sent-failed' },
            }),
        );
    });

    it('PERFORMANCE: deve respeitar o teto de concurrency (ex: 5) ao drenar um lote de 15 e-mails e isolar falhas inesperadas por item', async () => {
        const provider = new OutboxMailProvider(outboxRepo);
        for (let i = 0; i < 15; i++) {
            await provider.sendMail(`user-${i}@vertice.com`, `Assunto ${i}`, `<p>Mensagem ${i}</p>`);
        }

        let inFlight = 0;
        let maxObservedConcurrency = 0;

        mockSmtp.sendMail.mockImplementation(async (to) => {
            inFlight += 1;
            maxObservedConcurrency = Math.max(maxObservedConcurrency, inFlight);
            await new Promise((resolve) => setTimeout(resolve, 10));
            inFlight -= 1;

            if (to === 'user-3@vertice.com') {
                throw new Error('Falha pontual SMTP');
            }
        });

        // Força erro inesperado no markFailed do item 3 para garantir que o runner não interrompa os demais
        const originalMarkFailed = outboxRepo.markFailed.bind(outboxRepo);
        vi.spyOn(outboxRepo, 'markFailed').mockImplementationOnce(async () => {
            throw new Error('Erro inesperado no banco ao marcar falha');
        });
        vi.spyOn(outboxRepo, 'markFailed').mockImplementation(originalMarkFailed);

        const worker = startMailOutboxWorker(outboxRepo, mockSmtp, {
            pollIntervalMs: 60_000,
            batchSize: 15,
            concurrency: 5,
        });
        const processed = await worker.processBatch();
        await worker.stop();

        expect(processed).toBe(15);
        expect(maxObservedConcurrency).toBe(5);
        expect(mockSmtp.sendMail).toHaveBeenCalledTimes(15);
        expect(outboxRepo.items.filter((item) => item.status === 'sent')).toHaveLength(14);
    });

    it('createMailPayloadCrypto deve versionar o payload (v1.), rejeitar versão adulterada e suportar rotação de chave via previousSecret', () => {
        const oldKey = '11111111111111111111111111111111';
        const newKey = '22222222222222222222222222222222';
        const payload = { to: 'paciente@vertice.com', subject: 'Lembrete', body: '<p>Consulta amanhã</p>' };

        const cryptoOld = createMailPayloadCrypto(oldKey);
        const encryptedWithOld = cryptoOld.encrypt(payload);

        expect(encryptedWithOld.startsWith('v1.')).toBe(true);
        expect(cryptoOld.decrypt(encryptedWithOld.replace(/^v1\./, 'v2.'))).toBeNull();

        // Durante a janela de rotação (nova chave principal + chave anterior): lê e-mails antigos e grava novos com a chave nova
        const cryptoRotating = createMailPayloadCrypto(newKey, oldKey);
        expect(cryptoRotating.decrypt(encryptedWithOld)).toEqual(payload);

        const encryptedWithNew = cryptoRotating.encrypt(payload);

        // Após remover a chave antiga: e-mails novos continuam legíveis e antigos falham
        const cryptoNewOnly = createMailPayloadCrypto(newKey);
        expect(cryptoNewOnly.decrypt(encryptedWithNew)).toEqual(payload);
        expect(cryptoNewOnly.decrypt(encryptedWithOld)).toBeNull();
    });
});
