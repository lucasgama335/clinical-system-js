import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsentsService } from '../consents.service';
import { CONSENT_POLICIES, ConsentPolicyDefinition } from '../policies/consent-policies.catalog';
import { IUserConsentsComplianceProvider } from '../providers/consents-compliance-cache.provider';
import { InMemoryConsentsRepository } from './repositories/in-memory-consents.repository';

const policyVersion = (type: string) => CONSENT_POLICIES.find((policy) => policy.type === type)?.version ?? '';
const TERMS_OF_SERVICE_VERSION = policyVersion('terms_of_service');
const PRIVACY_POLICY_VERSION = policyVersion('privacy_policy');
const DATA_PROCESSING_VERSION = policyVersion('data_processing');
const MARKETING_VERSION = policyVersion('marketing');

describe('[UNIT TEST]: Módulo de Consentimentos - Service', () => {
    let consentsRepository: InMemoryConsentsRepository;
    let usersRepository: InMemoryUsersRepository;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let complianceProvider: {
        isCompliant: ReturnType<typeof vi.fn>;
        invalidate: ReturnType<typeof vi.fn>;
        markNonCompliant: ReturnType<typeof vi.fn>;
    };
    let consentsService: ConsentsService;

    beforeEach(() => {
        consentsRepository = new InMemoryConsentsRepository();
        usersRepository = new InMemoryUsersRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);
        complianceProvider = {
            isCompliant: vi.fn().mockResolvedValue(true),
            invalidate: vi.fn().mockResolvedValue(undefined),
            markNonCompliant: vi.fn().mockResolvedValue(undefined),
        };

        consentsService = new ConsentsService(consentsRepository, usersRepository, auditLogsService, complianceProvider as unknown as IUserConsentsComplianceProvider);
    });

    describe('[method]: #registerConsent', () => {
        it('deve registrar um novo consentimento com IP, User-Agent, versão vigente, invalidar cache e auditar', async () => {
            const user = await usersRepository.create(makeCreateUser());

            const consent = await consentsService.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '192.168.1.10', 'Mozilla/5.0');

            expect(consent.userId).toBe(user.id);
            expect(consent.type).toBe('terms_of_service');
            expect(consent.version).toBe(TERMS_OF_SERVICE_VERSION);
            expect(consent.ipAddress).toBe('192.168.1.10');
            expect(consent.userAgent).toBe('Mozilla/5.0');
            expect(consent.revokedAt).toBeNull();
            expect(complianceProvider.invalidate).toHaveBeenCalledWith(user.id);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.CONSENT_GRANTED,
                entityType: 'consent',
                entityId: consent.id,
                subjectId: user.id,
                metadata: { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION },
            });
        });

        it('não deve invalidar o cache de compliance ao registrar consentimento opcional (marketing)', async () => {
            const user = await usersRepository.create(makeCreateUser());

            const consent = await consentsService.registerConsent(user.id, { type: 'marketing', version: MARKETING_VERSION }, '127.0.0.1', 'Chrome');

            expect(consent.type).toBe('marketing');
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
            expect(complianceProvider.markNonCompliant).not.toHaveBeenCalled();
        });

        it('deve rejeitar com 400 quando a versão informada não corresponder à versão vigente do catálogo', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(consentsService.registerConsent(user.id, { type: 'terms_of_service', version: 'v0.9' }, '127.0.0.1', null)).rejects.toMatchObject({
                statusCode: 400,
                message: `A versão informada (v0.9) não corresponde à versão vigente (${TERMS_OF_SERVICE_VERSION}) de "Termos de Uso".`,
            });
            expect(consentsRepository.items).toHaveLength(0);
        });

        it('IDEMPOTÊNCIA: deve retornar o consentimento existente sem duplicar auditoria nem invalidar cache novamente', async () => {
            const user = await usersRepository.create(makeCreateUser());

            const first = await consentsService.registerConsent(user.id, { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION }, '127.0.0.1', 'Chrome');
            const second = await consentsService.registerConsent(user.id, { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION }, '127.0.0.1', 'Chrome');

            expect(second.id).toBe(first.id);
            expect(consentsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(complianceProvider.invalidate).toHaveBeenCalledTimes(1);
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não invalidar cache caso auditLogger.record falhe ao registrar consentimento', async () => {
            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit DB failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new ConsentsService(
                consentsRepository,
                usersRepository,
                failingAuditLogger,
                complianceProvider as unknown as IUserConsentsComplianceProvider,
            );
            const user = await usersRepository.create(makeCreateUser());

            await expect(serviceWithFailingAudit.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '127.0.0.1', 'Chrome')).rejects.toThrow(
                'Audit DB failure',
            );
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
        });

        it('deve revogar a versão anterior e preservar o histórico (LGPD Art. 8º) ao aceitar nova versão vigente', async () => {
            const user = await usersRepository.create(makeCreateUser());

            const v1 = await consentsService.registerConsent(user.id, { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION }, '127.0.0.1', 'Chrome');

            const upgradedCatalog: ConsentPolicyDefinition[] = CONSENT_POLICIES.map((policy) => (policy.type === 'privacy_policy' ? { ...policy, version: '9.9.9' } : policy));
            const consentsServiceV2 = new ConsentsService(
                consentsRepository,
                usersRepository,
                auditLogsService,
                complianceProvider as unknown as IUserConsentsComplianceProvider,
                upgradedCatalog,
            );

            const v2 = await consentsServiceV2.registerConsent(user.id, { type: 'privacy_policy', version: '9.9.9' }, '127.0.0.1', 'Firefox');

            const overview = await consentsServiceV2.getMyConsents(user.id);
            expect(v2.id).not.toBe(v1.id);
            expect(overview.active).toHaveLength(1);
            expect(overview.active[0].version).toBe('9.9.9');
            expect(overview.history).toHaveLength(2);
            expect(overview.history.find((c) => c.id === v1.id)?.revokedAt).toBeInstanceOf(Date);
        });

        it('deve retornar 404 se o usuário não existir', async () => {
            await expect(
                consentsService.registerConsent('non-existent-id', { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '127.0.0.1', null),
            ).rejects.toMatchObject({
                statusCode: 404,
            });
        });
    });

    describe('[method]: #registerConsentsBatch', () => {
        it('deve registrar múltiplos consentimentos de uma vez e tornar isCompliant = true ao cobrir os obrigatórios', async () => {
            const user = await usersRepository.create(makeCreateUser());
            const spyFindActive = vi.spyOn(consentsRepository, 'findActiveByUserId');

            const overview = await consentsService.registerConsentsBatch(
                user.id,
                {
                    consents: [
                        { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION },
                        { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION },
                        { type: 'data_processing', version: DATA_PROCESSING_VERSION },
                    ],
                },
                '10.0.0.1',
                'Chrome',
            );

            expect(overview.isCompliant).toBe(true);
            expect(overview.pendingRequired).toHaveLength(0);
            expect(overview.active).toHaveLength(3);
            expect(spyFindActive).not.toHaveBeenCalled();
            expect(complianceProvider.invalidate).toHaveBeenCalledWith(user.id);
            expect(auditLogsRepository.items).toHaveLength(3);
        });

        it('não deve invalidar o cache de compliance quando o lote contém apenas consentimentos opcionais', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await consentsService.registerConsentsBatch(user.id, { consents: [{ type: 'marketing', version: MARKETING_VERSION }] }, '10.0.0.1', 'Chrome');

            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
            expect(complianceProvider.markNonCompliant).not.toHaveBeenCalled();
        });

        it('IDEMPOTÊNCIA: deve auditar apenas novos itens do lote e não auditar nem invalidar cache em reenvio idempotente completo', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '10.0.0.1', 'Chrome');

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(complianceProvider.invalidate).toHaveBeenCalledTimes(1);

            // Lote parcial: terms_of_service já estava ativo; apenas privacy_policy é novo
            await consentsService.registerConsentsBatch(
                user.id,
                {
                    consents: [
                        { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION },
                        { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION },
                    ],
                },
                '10.0.0.1',
                'Chrome',
            );

            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[1].metadata).toEqual({
                type: 'privacy_policy',
                version: PRIVACY_POLICY_VERSION,
                batch: true,
            });
            expect(complianceProvider.invalidate).toHaveBeenCalledTimes(2);

            // Reenvio totalmente idempotente: nenhum novo audit log e nenhuma nova invalidação
            await consentsService.registerConsentsBatch(
                user.id,
                {
                    consents: [
                        { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION },
                        { type: 'privacy_policy', version: PRIVACY_POLICY_VERSION },
                    ],
                },
                '10.0.0.1',
                'Chrome',
            );

            expect(auditLogsRepository.items).toHaveLength(2);
            expect(complianceProvider.invalidate).toHaveBeenCalledTimes(2);
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não invalidar cache caso auditLogger.record falhe no lote', async () => {
            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit batch failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new ConsentsService(
                consentsRepository,
                usersRepository,
                failingAuditLogger,
                complianceProvider as unknown as IUserConsentsComplianceProvider,
            );
            const user = await usersRepository.create(makeCreateUser());

            await expect(
                serviceWithFailingAudit.registerConsentsBatch(
                    user.id,
                    {
                        consents: [{ type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }],
                    },
                    '10.0.0.1',
                    'Chrome',
                ),
            ).rejects.toThrow('Audit batch failure');
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
        });

        it('deve rejeitar o lote inteiro com 400 se qualquer item tiver versão diferente da vigente', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(
                consentsService.registerConsentsBatch(
                    user.id,
                    {
                        consents: [
                            { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION },
                            { type: 'privacy_policy', version: '9.9.9' },
                        ],
                    },
                    '10.0.0.1',
                    'Chrome',
                ),
            ).rejects.toMatchObject({ statusCode: 400 });

            expect(consentsRepository.items).toHaveLength(0);
        });
    });

    describe('[method]: #revokeMyConsent', () => {
        it('deve revogar consentimento ativo mantendo o registro histórico (LGPD Art. 18, IX), sem invalidar cache para política opcional, e auditar', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'marketing', version: MARKETING_VERSION }, '127.0.0.1', 'Chrome');

            const revoked = await consentsService.revokeMyConsent(user.id, 'marketing');

            expect(revoked.revokedAt).toBeInstanceOf(Date);
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
            expect(complianceProvider.markNonCompliant).not.toHaveBeenCalled();

            const overview = await consentsService.getMyConsents(user.id);
            expect(overview.active).toHaveLength(0);
            expect(overview.history).toHaveLength(1);
            expect(overview.isCompliant).toBe(false);
            expect(overview.pendingRequired.map((p) => p.type)).toEqual(['terms_of_service', 'privacy_policy', 'data_processing']);
            expect(auditLogsRepository.items[1]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.CONSENT_REVOKED,
                entityType: 'consent',
                subjectId: user.id,
            });
        });

        it('deve marcar cache de não conformidade imediatamente ao revogar política obrigatória (via markNonCompliant)', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '127.0.0.1', 'Chrome');
            complianceProvider.invalidate.mockClear();
            complianceProvider.markNonCompliant.mockClear();

            await consentsService.revokeMyConsent(user.id, 'terms_of_service');

            expect(complianceProvider.markNonCompliant).toHaveBeenCalledTimes(1);
            expect(complianceProvider.markNonCompliant).toHaveBeenCalledWith(user.id);
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
        });

        it('deve usar invalidate como fallback quando o provider de compliance não implementa markNonCompliant', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '127.0.0.1', 'Chrome');
            const legacyProvider = {
                isCompliant: vi.fn().mockResolvedValue(true),
                invalidate: vi.fn().mockResolvedValue(undefined),
            };
            const legacyService = new ConsentsService(consentsRepository, usersRepository, auditLogsService, legacyProvider as unknown as IUserConsentsComplianceProvider);

            await legacyService.revokeMyConsent(user.id, 'terms_of_service');

            expect(legacyProvider.invalidate).toHaveBeenCalledWith(user.id);
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não alterar cache caso auditLogger.record falhe ao revogar política obrigatória', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'terms_of_service', version: TERMS_OF_SERVICE_VERSION }, '127.0.0.1', 'Chrome');
            complianceProvider.invalidate.mockClear();
            complianceProvider.markNonCompliant.mockClear();

            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit revoke failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new ConsentsService(
                consentsRepository,
                usersRepository,
                failingAuditLogger,
                complianceProvider as unknown as IUserConsentsComplianceProvider,
            );

            await expect(serviceWithFailingAudit.revokeMyConsent(user.id, 'terms_of_service')).rejects.toThrow('Audit revoke failure');
            expect(complianceProvider.invalidate).not.toHaveBeenCalled();
            expect(complianceProvider.markNonCompliant).not.toHaveBeenCalled();
        });

        it('deve retornar 404 ao tentar revogar um consentimento que não está ativo', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(consentsService.revokeMyConsent(user.id, 'marketing')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Nenhum consentimento ativo encontrado para este tipo.',
            });
        });
    });

    describe('[method]: #getUserConsents', () => {
        it('deve exigir actorId não vazio (fail-closed com 401)', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(consentsService.getUserConsents(user.id, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });

        it('deve permitir auditoria administrativa de consentimentos usando apenas findAllByUserId e retornar 404 para inexistente', async () => {
            const user = await usersRepository.create(makeCreateUser());
            await consentsService.registerConsent(user.id, { type: 'data_processing', version: DATA_PROCESSING_VERSION }, '10.0.0.1', 'Safari');
            const spyFindActive = vi.spyOn(consentsRepository, 'findActiveByUserId');

            const overview = await consentsService.getUserConsents(user.id, 'admin-1');
            expect(overview.active).toHaveLength(1);
            expect(overview.active[0].type).toBe('data_processing');
            expect(overview.policies).toHaveLength(CONSENT_POLICIES.length);
            expect(overview.isCompliant).toBe(false);
            expect(spyFindActive).not.toHaveBeenCalled();
            expect(auditLogsRepository.items.at(-1)).toMatchObject({
                actorId: 'admin-1',
                action: AUDIT_ACTIONS.CONSENT_VIEWED_BY_ADMIN,
                entityType: 'user',
                entityId: user.id,
                subjectId: user.id,
            });

            await expect(consentsService.getUserConsents('inexistente', 'admin-1')).rejects.toMatchObject({ statusCode: 404 });
        });
    });
});
