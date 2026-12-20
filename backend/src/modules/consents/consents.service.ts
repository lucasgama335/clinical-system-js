import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { computePendingRequiredPolicies, CONSENT_POLICIES, ConsentPolicyDefinition, getConsentPolicy } from './policies/consent-policies.catalog';
import { IUserConsentsComplianceProvider, persistNonCompliantConsentsInCache } from './providers/consents-compliance-cache.provider';
import { IConsentsRepository } from './repositories/consents.repository';
import { RegisterConsentDTO, RegisterConsentsBatchDTO } from './schemas/consents.schemas';
import { ConsentType, UserConsent, UserConsentsOverview } from './types/consents.types';

export class ConsentsService {
    constructor(
        private readonly consentsRepository: IConsentsRepository,
        private readonly usersRepository: IUsersRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly consentsComplianceProvider?: IUserConsentsComplianceProvider,
        private readonly catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES,
    ) {}

    private assertValidCurrentPolicyVersion(type: ConsentType, version: string): ConsentPolicyDefinition {
        const policy = getConsentPolicy(type, this.catalog);
        if (!policy) {
            throw new AppError('Tipo de política/consentimento não encontrado no catálogo vigente.', 400);
        }
        if (policy.version !== version) {
            throw new AppError(`A versão informada (${version}) não corresponde à versão vigente (${policy.version}) de "${policy.title}".`, 400);
        }
        return policy;
    }

    private buildOverview(history: UserConsent[]): UserConsentsOverview {
        const active = history.filter((consent) => consent.revokedAt === null);
        const pendingRequired = computePendingRequiredPolicies(active, this.catalog);
        return {
            active,
            history,
            policies: [...this.catalog],
            pendingRequired,
            isCompliant: pendingRequired.length === 0,
        };
    }

    getPolicies(): ConsentPolicyDefinition[] {
        return [...this.catalog];
    }

    async registerConsent(userId: string, data: RegisterConsentDTO, ipAddress: string, userAgent: string | null): Promise<UserConsent> {
        const user = await this.usersRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const policy = this.assertValidCurrentPolicyVersion(data.type, data.version);
        const { consent, created } = await this.usersRepository.transaction(async (tx) => {
            const result = await this.consentsRepository.grantConsent(
                {
                    userId,
                    type: data.type,
                    version: data.version,
                    ipAddress,
                    userAgent,
                },
                tx,
            );
            if (result.created) {
                await this.auditLogger.record(
                    {
                        actorId: userId,
                        action: AUDIT_ACTIONS.CONSENT_GRANTED,
                        entityType: 'consent',
                        entityId: result.consent.id,
                        subjectId: userId,
                        metadata: {
                            type: result.consent.type,
                            version: result.consent.version,
                        },
                    },
                    tx,
                );
            }
            return result;
        });
        if (created && policy.required) {
            await this.consentsComplianceProvider?.invalidate(userId);
        }
        return consent;
    }

    async registerConsentsBatch(userId: string, data: RegisterConsentsBatchDTO, ipAddress: string, userAgent: string | null): Promise<UserConsentsOverview> {
        const user = await this.usersRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        for (const item of data.consents) {
            this.assertValidCurrentPolicyVersion(item.type, item.version);
        }
        const { history, hasRequiredChanges } = await this.usersRepository.transaction(async (tx) => {
            const grantedResults = await this.consentsRepository.grantConsentsBatch(
                data.consents.map((item) => ({
                    userId,
                    type: item.type,
                    version: item.version,
                    ipAddress,
                    userAgent,
                })),
                tx,
            );
            const newlyCreated = grantedResults.filter((item) => item.created).map((item) => item.consent);
            for (const consent of newlyCreated) {
                await this.auditLogger.record(
                    {
                        actorId: userId,
                        action: AUDIT_ACTIONS.CONSENT_GRANTED,
                        entityType: 'consent',
                        entityId: consent.id,
                        subjectId: userId,
                        metadata: {
                            type: consent.type,
                            version: consent.version,
                            batch: true,
                        },
                    },
                    tx,
                );
            }
            const updatedHistory = await this.consentsRepository.findAllByUserId(userId, undefined, tx);
            const hasRequiredChanges = newlyCreated.some((consent) => Boolean(getConsentPolicy(consent.type, this.catalog)?.required));
            return { history: updatedHistory, hasRequiredChanges };
        });
        if (hasRequiredChanges) {
            await this.consentsComplianceProvider?.invalidate(userId);
        }
        return this.buildOverview(history);
    }

    async getMyConsents(userId: string): Promise<UserConsentsOverview> {
        const user = await this.usersRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const history = await this.consentsRepository.findAllByUserId(userId);
        return this.buildOverview(history);
    }

    async revokeMyConsent(userId: string, type: ConsentType): Promise<UserConsent> {
        const user = await this.usersRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const revoked = await this.usersRepository.transaction(async (tx) => {
            const updated = await this.consentsRepository.revokeActiveByType(userId, type, tx);
            if (!updated) {
                throw new AppError('Nenhum consentimento ativo encontrado para este tipo.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId: userId,
                    action: AUDIT_ACTIONS.CONSENT_REVOKED,
                    entityType: 'consent',
                    entityId: updated.id,
                    subjectId: userId,
                    metadata: {
                        type: updated.type,
                        version: updated.version,
                    },
                },
                tx,
            );
            return updated;
        });
        if (getConsentPolicy(type, this.catalog)?.required) {
            await persistNonCompliantConsentsInCache(this.consentsComplianceProvider, userId);
        }
        return revoked;
    }

    async getUserConsents(targetUserId: string, actorId: string): Promise<UserConsentsOverview> {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
        const user = await this.usersRepository.findById(targetUserId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const history = await this.consentsRepository.findAllByUserId(targetUserId);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.CONSENT_VIEWED_BY_ADMIN,
            entityType: 'user',
            entityId: targetUserId,
            subjectId: targetUserId,
        });
        return this.buildOverview(history);
    }
}
