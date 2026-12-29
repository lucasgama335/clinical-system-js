import { AppError } from '@/common/exceptions/AppError';
import { ensureAuthenticatedMiddleware } from '@/common/http/middlewares/ensure-authenticated-middleware';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider, JsonWebTokenProvider } from '@/common/infra/providers/token.provider';
import { env } from '@/env';
import { IRedisCache, IUserSessionsRevocationProvider, UserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { InMemoryLoginAttemptsRepository } from '@/modules/authentication/tests/repositories/in-memory-login-attempts.repository';
import { InMemoryRefreshTokensRepository } from '@/modules/authentication/tests/repositories/in-memory-refresh-tokens.repository';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUserPermissionsRepository } from '@/modules/user-access/repositories/user-permissions.repository';
import type { IUserAvatarUploadManager } from '../services/user-avatar.service';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IUserEmailConfirmationProvider } from '../providers/email-confirmation-cache.provider';
import { UserService, type IProfessionalCommissionDefaultsProvider } from '../users.service';
import { makeCreateUser, makeCreateUserDTO } from './factories/users.factory';
import { InMemoryUsersRepository } from './repositories/in-memory-users.repository';

const SUPER_ADMIN_ID = 'super-admin-id';

describe('[UNIT TEST]: Módulo de Usuários - Service', () => {
    let usersRepository: InMemoryUsersRepository;
    let refreshTokenRepository: InMemoryRefreshTokensRepository;
    let loginAttemptsRepository: InMemoryLoginAttemptsRepository;

    let hashProvider: IHashProvider;
    let tokenProvider: ITokenProvider;
    let mailProvider: IMailProvider;
    let userPermissionsProvider: IUserPermissionsProvider;
    let userPermissionsRepository: {
        checkPermissionsExist: ReturnType<typeof vi.fn>;
        getPermissionCodesByIds: ReturnType<typeof vi.fn>;
        setPermissions: ReturnType<typeof vi.fn>;
    };
    let userSessionRevocationProvider: IUserSessionsRevocationProvider;
    let userEmailConfirmationProvider: IUserEmailConfirmationProvider;
    let professionalCommissionDefaultsProvider: { ensureDefaultCommissionRule: ReturnType<typeof vi.fn> };
    let auditLogger: IAuditLogger & { record: ReturnType<typeof vi.fn> };

    let usersService: UserService;

    beforeEach(() => {
        vi.clearAllMocks();

        usersRepository = new InMemoryUsersRepository();
        refreshTokenRepository = new InMemoryRefreshTokensRepository();
        loginAttemptsRepository = new InMemoryLoginAttemptsRepository();

        hashProvider = {
            hash: vi.fn().mockResolvedValue('hashed-password-123'),
            compare: vi.fn().mockResolvedValue(true),
        };

        tokenProvider = {
            generate: vi.fn().mockReturnValue('access-token'),
            generatePasswordResetToken: vi.fn().mockReturnValue('reset-token'),
            generateEmailConfirmationToken: vi.fn().mockReturnValue('email-confirmation-token'),
            verify: vi.fn(),
            verifyPasswordResetToken: vi.fn(),
            verifyEmailConfirmationToken: vi.fn(),
            decode: vi.fn(),
        };

        mailProvider = {
            sendMail: vi.fn().mockResolvedValue(undefined),
            notifyEnqueued: vi.fn(),
        };

        userPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue(['*']),
            invalidatePermissions: vi.fn().mockResolvedValue(undefined),
            invalidatePermissionsForUsers: vi.fn().mockResolvedValue(undefined),
            getAffectedUserIdsByDepartment: vi.fn().mockResolvedValue([]),
            getAffectedUserIdsByPermission: vi.fn().mockResolvedValue([]),
            invalidatePermissionsByDepartment: vi.fn().mockResolvedValue(undefined),
            invalidatePermissionsByPermission: vi.fn().mockResolvedValue(undefined),
        };

        userPermissionsRepository = {
            checkPermissionsExist: vi.fn().mockResolvedValue(true),
            getPermissionCodesByIds: vi.fn().mockResolvedValue(['users:show']),
            setPermissions: vi.fn().mockResolvedValue(null),
        };

        userSessionRevocationProvider = {
            getSessionValidationState: vi.fn().mockResolvedValue({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            }),
            getRevokedAt: vi.fn().mockResolvedValue(null),
            revokeAllTokens: vi.fn().mockResolvedValue(undefined),
            invalidateRevokedAtCache: vi.fn().mockResolvedValue(undefined),
            markTokensRevokedInCache: vi.fn().mockResolvedValue(undefined),
            markUserRevokedInCache: vi.fn().mockResolvedValue(undefined),
            revokeSession: vi.fn().mockResolvedValue(undefined),
            isSessionRevoked: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn().mockResolvedValue(true),
            markUserActiveInCache: vi.fn().mockResolvedValue(undefined),
        };

        userEmailConfirmationProvider = {
            getStatus: vi.fn().mockResolvedValue('confirmed'),
            invalidate: vi.fn().mockResolvedValue(undefined),
        };

        professionalCommissionDefaultsProvider = {
            ensureDefaultCommissionRule: vi.fn().mockResolvedValue(undefined),
        };

        auditLogger = {
            record: vi.fn().mockResolvedValue(undefined),
            recordBestEffort: vi.fn().mockResolvedValue(undefined),
        } as unknown as IAuditLogger & { record: ReturnType<typeof vi.fn> };

        usersService = new UserService({
            userRepository: usersRepository,
            hashProvider,
            tokenProvider,
            mailProvider,
            userPermissionsProvider,
            userPermissionsRepository: userPermissionsRepository as unknown as Pick<
                IUserPermissionsRepository,
                'checkPermissionsExist' | 'getPermissionCodesByIds' | 'setPermissions'
            >,
            userSessionRevocationProvider,
            refreshTokenRepository,
            loginAttemptsRepository,
            userEmailConfirmationProvider,
            auditLogger,
            professionalCommissionDefaultsProvider:
                professionalCommissionDefaultsProvider as unknown as IProfessionalCommissionDefaultsProvider,
        });
    });

    describe('[method]: #list', () => {
        it('deve retornar usuários paginados sem campos sensíveis (passwordHash e totpSecret) e com metadados corretos', async () => {
            await usersRepository.create(makeCreateUser({ firstName: 'Ana', email: 'ana@example.com', totpSecret: 'encrypted-secret' }));
            await usersRepository.create(makeCreateUser({ firstName: 'Bruno', email: 'bruno@example.com' }));
            await usersRepository.create(makeCreateUser({ firstName: 'Carla', email: 'carla@example.com' }));

            const result = await usersService.list(1, 2);

            expect(result.users).toHaveLength(2);
            expect(result.users.every((u) => !('passwordHash' in u) && !('totpSecret' in u))).toBe(true);
            expect(result.meta).toEqual({
                page: 1,
                limit: 2,
                total: 3,
                totalPages: 2,
            });
        });

        it('deve garantir totalPages igual a 1 quando nenhum usuário corresponder aos filtros', async () => {
            const result = await usersService.list(1, 20, { search: 'inexistente' });

            expect(result.users).toEqual([]);
            expect(result.meta).toEqual({
                page: 1,
                limit: 20,
                total: 0,
                totalPages: 1,
            });
        });
    });

    describe('[method]: #getProfile', () => {
        it('deve retornar o perfil seguro do usuário existente sem passwordHash nem totpSecret', async () => {
            const created = await usersRepository.create(makeCreateUser({ totpSecret: 'secret-enc' }));

            const profile = await usersService.getProfile(created.id);

            expect(profile.id).toBe(created.id);
            expect(profile.email).toBe(created.email);
            expect(profile).not.toHaveProperty('passwordHash');
            expect(profile).not.toHaveProperty('totpSecret');
        });

        it('deve lançar AppError 404 quando o usuário não existir', async () => {
            await expect(usersService.getProfile('user-inexistente')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
        });
    });

    describe('[method]: #getOwnPermissions', () => {
        it('deve lançar AppError 404 quando o usuário não existir', async () => {
            await expect(usersService.getOwnPermissions('user-inexistente')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
        });

        it('deve retornar permissões ordenadas para usuário comum e ["*"] para Super Admin', async () => {
            const regularUser = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const superUser = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValueOnce(['users:show', 'departments:show', 'appointments:create']);
            const regularResult = await usersService.getOwnPermissions(regularUser.id);
            expect(regularResult).toEqual({
                isSuperUser: false,
                permissions: ['appointments:create', 'departments:show', 'users:show'],
            });

            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValueOnce(['*']);
            const superResult = await usersService.getOwnPermissions(superUser.id);
            expect(superResult).toEqual({
                isSuperUser: true,
                permissions: ['*'],
            });
        });
    });

    describe('[method]: #registerUser', () => {
        it('SEGURANÇA (fail-closed): deve lançar 401 quando actorId vier vazio', async () => {
            await expect(usersService.registerUser(makeCreateUserDTO(), '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            expect(hashProvider.hash).not.toHaveBeenCalled();
        });

        it('deve lançar AppError 409 se já existir usuário cadastrado com o mesmo e-mail', async () => {
            const existing = await usersRepository.create(makeCreateUser({ email: 'duplicado@example.com' }));

            await expect(usersService.registerUser(makeCreateUserDTO({ email: existing.email }), SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: 'Esse e-mail já está vinculado a uma conta cadastrada no sistema.',
            });
            expect(hashProvider.hash).not.toHaveBeenCalled();
        });

        it('deve lançar AppError 400 se algum ID de departamento informado não existir', async () => {
            await expect(usersService.registerUser(makeCreateUserDTO({ departments: ['dept-inexistente'] }), SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Um ou mais IDs de departamentos informados são inválidos ou não existem.',
            });
        });

        it('SEGURANÇA: deve bloquear (403) vínculo de departamento com permissões que o ator não possui', async () => {
            const deptFinance = 'dept-finance';
            usersRepository.validDepartmentIds.add(deptFinance);
            usersRepository.departmentPermissionCodesMap.set(deptFinance, ['finance:approve', 'users:show']);
            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['users:create', 'users:show']);

            await expect(usersService.registerUser(makeCreateUserDTO({ departments: [deptFinance] }), 'actor-id')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Você não pode vincular departamentos que concedam permissões que você não possui.',
            });
            expect(usersRepository.items).toHaveLength(0);
        });

        it('deve criar o usuário, gerar token vinculado ao e-mail, escapar HTML no nome e enfileirar e-mail de confirmação', async () => {
            const deptSupport = 'dept-support';
            usersRepository.validDepartmentIds.add(deptSupport);
            usersRepository.departmentPermissionCodesMap.set(deptSupport, ['users:show']);
            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['users:create', 'users:show']);

            const dto = makeCreateUserDTO({
                firstName: '<script>Alert</script>',
                lastName: 'Silva',
                email: 'novo@example.com',
                departments: [deptSupport],
            });

            const created = await usersService.registerUser(dto, 'actor-id');

            expect(created).not.toHaveProperty('passwordHash');
            expect(created.email).toBe('novo@example.com');
            expect(hashProvider.hash).toHaveBeenCalledWith(dto.password);
            expect(tokenProvider.generateEmailConfirmationToken).toHaveBeenCalledWith(created.id, 'novo@example.com', false);
            expect(mailProvider.sendMail).toHaveBeenCalledWith('novo@example.com', 'Confirmação de E-mail', undefined, {
                template: {
                    name: 'user-email-confirmation',
                    data: {
                        name: '<script>Alert</script> Silva',
                        confirmationUrl: expect.stringContaining(`${env.FRONTEND_URL}/confirmar-email?token=email-confirmation-token`),
                    },
                },
            });
            expect(mailProvider.notifyEnqueued).toHaveBeenCalledOnce();
            expect(professionalCommissionDefaultsProvider.ensureDefaultCommissionRule).toHaveBeenCalledWith(
                created.id,
                undefined,
            );
        });

        it('deve salvar permissões diretas iniciais na mesma transação e auditar os IDs', async () => {
            const permissionId = '44444444-4444-4444-8444-444444444441';

            const created = await usersService.registerUser(
                makeCreateUserDTO({ permissions: [permissionId, permissionId] }),
                SUPER_ADMIN_ID,
            );

            expect(userPermissionsRepository.checkPermissionsExist).toHaveBeenCalledWith([permissionId]);
            expect(userPermissionsRepository.setPermissions).toHaveBeenCalledWith(
                created.id,
                [permissionId],
                SUPER_ADMIN_ID,
                undefined,
            );
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.USER_CREATED,
                    metadata: expect.objectContaining({ permissionIds: [permissionId] }),
                }),
                undefined,
            );
        });

        it('deve bloquear permissões iniciais inexistentes (400) e que o ator não possui (403)', async () => {
            const permissionId = '44444444-4444-4444-8444-444444444442';
            userPermissionsRepository.checkPermissionsExist.mockResolvedValueOnce(false);

            await expect(
                usersService.registerUser(makeCreateUserDTO({ permissions: [permissionId] }), SUPER_ADMIN_ID),
            ).rejects.toMatchObject({ statusCode: 400 });

            userPermissionsRepository.checkPermissionsExist.mockResolvedValueOnce(true);
            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValueOnce(['users:create']);
            userPermissionsRepository.getPermissionCodesByIds.mockResolvedValueOnce(['patients:show']);

            await expect(
                usersService.registerUser(makeCreateUserDTO({ permissions: [permissionId] }), 'actor-id'),
            ).rejects.toMatchObject({ statusCode: 403 });
            expect(userPermissionsRepository.setPermissions).not.toHaveBeenCalled();
        });

        it('deve propagar erro e não notificar o worker se falhar ao enfileirar o e-mail na outbox dentro da transação', async () => {
            const outboxError = new Error('Outbox insert failed');
            vi.mocked(mailProvider.sendMail).mockRejectedValueOnce(outboxError);

            await expect(usersService.registerUser(makeCreateUserDTO(), SUPER_ADMIN_ID)).rejects.toThrow('Outbox insert failed');
            expect(mailProvider.notifyEnqueued).not.toHaveBeenCalled();
        });

        it('deve vincular atomicamente o documento do conselho informado no cadastro', async () => {
            const documentUploadId = '11111111-1111-4111-8111-111111111111';
            const uploadsService = {
                claimUpload: vi.fn(async (params: { uploadId: string; actorId: string; ownerEntityId: string }) => ({
                    id: params.uploadId,
                    uploadedById: params.actorId,
                    ownerEntityType: 'user',
                    ownerEntityId: params.ownerEntityId,
                })),
                releaseUpload: vi.fn(),
                deleteObjectAfterCommit: vi.fn(),
            };
            const service = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                uploadsService: uploadsService as unknown as IUserAvatarUploadManager,
            });

            const created = await service.registerUser(
                makeCreateUserDTO({ professionalCouncilDocumentUploadId: documentUploadId }),
                SUPER_ADMIN_ID,
            );

            expect(created.professionalCouncilDocumentUploadId).toBe(documentUploadId);
            expect(created.professionalCouncilDocumentUrl).toBe(
                `/api/uploads/${documentUploadId}/content`,
            );
            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: documentUploadId,
                    actorId: SUPER_ADMIN_ID,
                    expectedPurpose: 'professional_council_document',
                    ownerEntityType: 'user',
                    ownerEntityId: created.id,
                },
                undefined,
            );
        });

        it('deve retornar 500 quando o cadastro informar documento do conselho sem uploadsService configurado', async () => {
            await expect(
                usersService.registerUser(
                    makeCreateUserDTO({
                        professionalCouncilDocumentUploadId: '11111111-1111-4111-8111-111111111111',
                    }),
                    SUPER_ADMIN_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });
            expect(usersRepository.items).toHaveLength(0);
        });
    });

    describe('[method]: #updateOwnProfile', () => {
        it('deve lançar AppError 400 quando nenhum campo for enviado', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(usersService.updateOwnProfile(user.id, {})).rejects.toMatchObject({
                statusCode: 400,
                message: 'Nenhum campo foi enviado para atualização.',
            });
        });

        it('deve retornar sem tocar no update do repositório quando os dados enviados forem idênticos aos atuais', async () => {
            const user = await usersRepository.create(makeCreateUser({ firstName: 'Maria', lastName: 'Souza' }));
            const spyUpdate = vi.spyOn(usersRepository, 'update');

            const result = await usersService.updateOwnProfile(user.id, { firstName: 'Maria' });

            expect(result.firstName).toBe('Maria');
            expect(spyUpdate).not.toHaveBeenCalled();
        });

        it('deve atualizar os campos permitidos do próprio perfil e retornar SafeUser', async () => {
            const user = await usersRepository.create(makeCreateUser({ firstName: 'Maria', phone: null }));

            const updated = await usersService.updateOwnProfile(user.id, { firstName: 'Mariana', phone: '(79) 99999-0000' });

            expect(updated.firstName).toBe('Mariana');
            expect(updated.phone).toBe('(79) 99999-0000');
            expect(updated).not.toHaveProperty('passwordHash');
        });

        it('deve atualizar e limpar os dados profissionais (conselho, UF, número e RQE) no próprio perfil', async () => {
            const user = await usersRepository.create(makeCreateUser({ firstName: 'Ana', lastName: 'Cardoso' }));

            const withCouncil = await usersService.updateOwnProfile(user.id, {
                professionalCouncilType: 'CRM',
                professionalCouncilState: 'SP',
                professionalCouncilNumber: '123456',
                professionalRqe: '45678',
            });

            expect(withCouncil.professionalCouncilType).toBe('CRM');
            expect(withCouncil.professionalCouncilState).toBe('SP');
            expect(withCouncil.professionalCouncilNumber).toBe('123456');
            expect(withCouncil.professionalRqe).toBe('45678');

            const cleared = await usersService.updateOwnProfile(user.id, {
                professionalCouncilType: null,
                professionalCouncilState: null,
                professionalCouncilNumber: null,
                professionalRqe: null,
            });

            expect(cleared.professionalCouncilType).toBeNull();
            expect(cleared.professionalCouncilState).toBeNull();
            expect(cleared.professionalCouncilNumber).toBeNull();
            expect(cleared.professionalRqe).toBeNull();
        });
    });

    describe('[method]: #updateUser', () => {
        it('SEGURANÇA (fail-closed): deve lançar 401 quando actorId vier vazio', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(usersService.updateUser(user.id, { firstName: 'Novo' }, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });

        it('deve lançar AppError 400 se payload estiver vazio e 404 se o usuário alvo não existir', async () => {
            await expect(usersService.updateUser('user-1', {}, SUPER_ADMIN_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(usersService.updateUser('user-inexistente', { firstName: 'Novo' }, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
        });

        it('SEGURANÇA: deve impedir (403) que usuário não-SuperAdmin altere uma conta Super Admin', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const superAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(usersService.updateUser(superAdmin.id, { firstName: 'Hacked' }, actor.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem alterar outro Super Admin.',
            });
        });

        it('deve lançar AppError 409 se o novo e-mail já pertencer a outro usuário', async () => {
            const userA = await usersRepository.create(makeCreateUser({ email: 'a@example.com' }));
            const userB = await usersRepository.create(makeCreateUser({ email: 'b@example.com' }));

            await expect(usersService.updateUser(userA.id, { email: userB.email }, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: 'Esse e-mail já está vinculado a uma conta cadastrada no sistema.',
            });
        });

        it('deve desconfirmar e-mail, revogar sessões em transação, gravar revogação ativa e invalidar cache pós-commit, gerar novo token vinculado ao novo e-mail e enfileirar e-mail de confirmação quando o e-mail é alterado', async () => {
            const user = await usersRepository.create(makeCreateUser({ email: 'old@example.com', isEmailConfirmed: true }));
            const spyToken = vi.spyOn(tokenProvider, 'generateEmailConfirmationToken');
            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeRefresh = vi.spyOn(refreshTokenRepository, 'revokeAllTokensByUser');

            const updated = await usersService.updateUser(user.id, { email: 'new@example.com' }, SUPER_ADMIN_ID);

            expect(updated.email).toBe('new@example.com');
            expect(updated.isEmailConfirmed).toBe(false);
            expect(spySetRevokedAt).toHaveBeenCalledWith(user.id, expect.any(Date), undefined);
            expect(spyRevokeRefresh).toHaveBeenCalledWith(user.id, undefined, undefined);
            expect(userEmailConfirmationProvider.invalidate).toHaveBeenCalledWith(user.id);
            expect(userSessionRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith(user.id, expect.any(Date));
            expect(userSessionRevocationProvider.invalidateRevokedAtCache).not.toHaveBeenCalled();
            expect(spyToken).toHaveBeenCalledWith(user.id, 'new@example.com', false);
            expect(mailProvider.sendMail).toHaveBeenCalledWith('new@example.com', 'Confirmação de E-mail', undefined, {
                template: {
                    name: 'user-email-confirmation',
                    data: {
                        name: expect.any(String),
                        confirmationUrl: expect.stringContaining(`${env.FRONTEND_URL}/confirmar-email?token=email-confirmation-token`),
                    },
                },
            });
            expect(mailProvider.notifyEnqueued).toHaveBeenCalledOnce();
        });

        it('SEGURANÇA: deve bloquear (403) alteração de usuário que possua permissões que o ator não possui (anti-escalação)', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const manager = await usersRepository.create(makeCreateUser({ email: 'gerente@example.com', isSuperUser: false }));

            vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
                if (userId === actor.id) return ['users:update', 'users:show'];
                if (userId === manager.id) return ['users:show', 'finance:approve'];
                return [];
            });

            await expect(usersService.updateUser(manager.id, { email: 'atacante@example.com' }, actor.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.',
            });
            expect((await usersRepository.findById(manager.id))?.email).toBe('gerente@example.com');
        });

        it('deve permitir atualização quando o ator cobre todas as permissões do alvo e enfileirar alerta de segurança ao e-mail antigo', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const target = await usersRepository.create(makeCreateUser({ firstName: 'Carlos', lastName: 'Lima', email: 'old@example.com', isEmailConfirmed: true }));

            vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
                if (userId === actor.id) return ['users:update', 'users:change-email', 'users:show', 'reports:view'];
                if (userId === target.id) return ['users:show'];
                return [];
            });

            const updated = await usersService.updateUser(target.id, { email: 'new@example.com' }, actor.id);

            expect(updated.email).toBe('new@example.com');
            expect(mailProvider.sendMail).toHaveBeenCalledWith('old@example.com', 'Alerta de Segurança — E-mail da conta alterado', undefined, {
                template: {
                    name: 'user-email-changed',
                    data: {
                        name: 'Carlos Lima',
                        newEmail: 'new@example.com',
                    },
                },
            });
            expect(mailProvider.notifyEnqueued).toHaveBeenCalledOnce();
        });

        it('SEGURANÇA (N1): deve bloquear (403) a troca do próprio e-mail pela rota administrativa PATCH /users/:id', async () => {
            const admin = await usersRepository.create(makeCreateUser({ email: 'admin@example.com', isEmailConfirmed: true, isSuperUser: true }));

            await expect(usersService.updateUser(admin.id, { email: 'atacante@example.com' }, admin.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Você não pode alterar seu próprio e-mail por esta rota.',
            });

            expect((await usersRepository.findById(admin.id))?.email).toBe('admin@example.com');
            expect(mailProvider.sendMail).not.toHaveBeenCalled();
        });

        it('deve permitir ao próprio usuário atualizar nome/telefone em PATCH /users/:id quando o e-mail enviado for igual ao atual', async () => {
            const admin = await usersRepository.create(makeCreateUser({ firstName: 'Ana', email: 'admin@example.com', isEmailConfirmed: true }));

            const updated = await usersService.updateUser(admin.id, { firstName: 'Ana Clara', email: 'admin@example.com' }, admin.id);

            expect(updated.firstName).toBe('Ana Clara');
            expect(updated.email).toBe('admin@example.com');
            expect(updated.isEmailConfirmed).toBe(true);
        });
    });

    describe('[method]: #deleteUser', () => {
        it('SEGURANÇA (fail-closed): deve lançar 401 quando actorId vier vazio', async () => {
            const target = await usersRepository.create(makeCreateUser());

            await expect(usersService.deleteUser(target.id, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            expect(await usersRepository.findById(target.id)).not.toBeNull();
        });

        it('deve impedir (400) autoexclusão pela rota administrativa', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(usersService.deleteUser(user.id, user.id)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Você não pode excluir sua própria conta por esta rota.',
            });
        });

        it('SEGURANÇA: deve impedir (403) que usuário não-SuperAdmin exclua um Super Admin', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const superAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(usersService.deleteUser(superAdmin.id, actor.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem excluir um Super Admin.',
            });
        });

        it('deve anonimizar login_attempts, excluir o usuário em transação e invalidar/marcar caches no Redis após o commit', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const target = await usersRepository.create(makeCreateUser({ email: 'deletar@example.com' }));
            await loginAttemptsRepository.generateAttempt('success', '203.0.113.1', 'Aracaju', 'SE', 'BR', 'Windows', 'desktop', target.email, target.id);

            const spyAnonymize = vi.spyOn(loginAttemptsRepository, 'anonymizeByUser');
            const spyDelete = vi.spyOn(usersRepository, 'delete');

            await usersService.deleteUser(target.id, actor.id);

            expect(spyAnonymize).toHaveBeenCalledWith(target.id, target.email, undefined);
            expect(await usersRepository.findById(target.id)).toBeNull();
            expect(userPermissionsProvider.invalidatePermissions).toHaveBeenCalledWith(target.id);
            expect(userEmailConfirmationProvider.invalidate).toHaveBeenCalledWith(target.id);
            expect(userSessionRevocationProvider.markUserRevokedInCache).toHaveBeenCalledWith(target.id);
            // Garante que o timestamp no Redis só é gravado DEPOIS da remoção no banco
            expect(vi.mocked(userSessionRevocationProvider.markUserRevokedInCache).mock.invocationCallOrder[0]).toBeGreaterThan(spyDelete.mock.invocationCallOrder[0]);
            expect(loginAttemptsRepository.items[0].email).toBeNull();
            expect(loginAttemptsRepository.items[0].userId).toBeNull();
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não invalidar caches se auditLogger.record falhar dentro da transação', async () => {
            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit write failed')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                auditLogger: failingAuditLogger,
            });

            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const target = await usersRepository.create(makeCreateUser());

            await expect(serviceWithFailingAudit.deleteUser(target.id, actor.id)).rejects.toThrow('Audit write failed');
            expect(userSessionRevocationProvider.markUserRevokedInCache).not.toHaveBeenCalled();
            expect(userPermissionsProvider.invalidatePermissions).not.toHaveBeenCalled();
            expect(userEmailConfirmationProvider.invalidate).not.toHaveBeenCalled();
        });

        it('SEGURANÇA: JWT de usuário recém-excluído deve ser bloqueado imediatamente (401) pelo authMiddleware mesmo com session-revoked:${sid} em cache como "0"', async () => {
            const redisStore = new Map<string, string>();
            const cache: IRedisCache = {
                get: async (key) => redisStore.get(key) ?? null,
                set: async (key, value) => {
                    redisStore.set(key, value);
                    return 'OK';
                },
                del: async (key) => (redisStore.delete(key) ? 1 : 0),
            };

            const realRevocationProvider = new UserSessionsRevocationProvider(usersRepository, cache, refreshTokenRepository);
            const serviceWithRealRevocation = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider: realRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
            });

            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const target = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            // Simula cache quente da sessão ativa antes da exclusão (janela de 5min)
            redisStore.set('session-revoked:sid-ativo-1', '0');

            const issuedBeforeDeletionMs = Date.now() - 1000;
            await serviceWithRealRevocation.deleteUser(target.id, actor.id);

            vi.mocked(tokenProvider.verify).mockReturnValue({
                sub: target.id,
                sid: 'sid-ativo-1',
                iatMs: issuedBeforeDeletionMs,
            });

            const authMiddleware = ensureAuthenticatedMiddleware(tokenProvider, realRevocationProvider);
            const next = vi.fn();

            await expect(authMiddleware({ headers: { authorization: 'Bearer jwt-do-usuario-excluido' } } as Request, {} as Response, next)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
            });
            expect(next).not.toHaveBeenCalled();
        });

        it('SEGURANÇA: deve bloquear (403) exclusão de usuário que possua permissões que o ator não possui (anti-escalação)', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const manager = await usersRepository.create(makeCreateUser({ isSuperUser: false }));

            vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
                if (userId === actor.id) return ['users:delete', 'users:show'];
                if (userId === manager.id) return ['finance:approve'];
                return [];
            });

            await expect(usersService.deleteUser(manager.id, actor.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.',
            });
            expect(await usersRepository.findById(manager.id)).not.toBeNull();
        });
    });

    describe('[method]: #confirmEmail', () => {
        it('deve retornar AppError 401 se o token não puder ser decodificado ou não contiver sub', async () => {
            vi.mocked(tokenProvider.decode).mockReturnValue(null);

            await expect(usersService.confirmEmail('token-malformado')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });
        });

        it('deve retornar AppError 401 se o usuário referenciado no token não existir', async () => {
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: 'usuario-inexistente' });

            await expect(usersService.confirmEmail('token-usuario-inexistente')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });
        });

        it('deve retornar AppError 401 se a verificação criptográfica do token falhar', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: createdUser.id });
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockImplementation(() => {
                throw new Error('invalid signature');
            });

            await expect(usersService.confirmEmail('token-invalido')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });
        });

        it('SEGURANÇA: deve retornar 401 para token forjado em conta suspensa (sem oráculo) e 403 para token válido em conta suspensa', async () => {
            const suspendedUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false, isActive: false }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: suspendedUser.id });

            // Token forjado -> 401
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockImplementationOnce(() => {
                throw new Error('invalid signature');
            });
            await expect(usersService.confirmEmail('token-forjado')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });

            // Token com assinatura válida -> 403 sem confirmar e-mail
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockReturnValueOnce({
                sub: suspendedUser.id,
                email: suspendedUser.email,
                purpose: 'email-confirmation',
            });
            await expect(usersService.confirmEmail('token-valido')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Sua conta está suspensa. Entre em contato com o administrador.',
            });
            expect((await usersRepository.findById(suspendedUser.id))?.isEmailConfirmed).toBe(false);
        });

        it('deve retornar AppError 400 se o token tiver assinatura válida, mas o purpose for diferente de email-confirmation', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: createdUser.id });
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockReturnValue({
                sub: createdUser.id,
                email: createdUser.email,
                purpose: 'other-purpose',
            });

            await expect(usersService.confirmEmail('token-com-purpose-errado')).rejects.toMatchObject({
                statusCode: 400,
                message: 'Token de confirmação de e-mail inválido.',
            });
        });

        it('deve retornar AppError 400 se o e-mail do usuário já estiver confirmado', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: createdUser.id });
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockReturnValue({
                sub: createdUser.id,
                email: createdUser.email,
                purpose: 'email-confirmation',
            });

            await expect(usersService.confirmEmail('token-ja-confirmado')).rejects.toBeInstanceOf(AppError);
            await expect(usersService.confirmEmail('token-ja-confirmado')).rejects.toMatchObject({
                statusCode: 400,
                message: 'Este e-mail já foi confirmado anteriormente.',
            });
        });

        it('deve confirmar o e-mail do usuário com sucesso e invalidar o cache quando o token e a assinatura forem válidos', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: createdUser.id });
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockReturnValue({
                sub: createdUser.id,
                email: createdUser.email,
                purpose: 'email-confirmation',
            });

            await usersService.confirmEmail('token-valido');

            expect(tokenProvider.verifyEmailConfirmationToken).toHaveBeenCalledWith('token-valido', createdUser.email, false);
            expect((await usersRepository.findById(createdUser.id))?.isEmailConfirmed).toBe(true);
            expect(userEmailConfirmationProvider.invalidate).toHaveBeenCalledWith(createdUser.id);
        });

        it('SEGURANÇA (TOCTOU em confirmEmail): deve retornar 401 se o e-mail mudar concorrentemente antes do UPDATE e 403 se a conta for suspensa', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ email: 'antigo@vertice.com', isEmailConfirmed: false, isActive: true }));
            vi.mocked(tokenProvider.decode).mockReturnValue({ sub: createdUser.id });
            vi.mocked(tokenProvider.verifyEmailConfirmationToken).mockReturnValue({
                sub: createdUser.id,
                email: 'antigo@vertice.com',
                purpose: 'email-confirmation',
            });

            // Simula troca concorrente de e-mail logo antes do UPDATE atômico
            vi.spyOn(usersRepository, 'confirmEmail').mockImplementationOnce(async () => {
                await usersRepository.update(createdUser.id, { email: 'novo@vertice.com' });
                return false;
            });

            await expect(usersService.confirmEmail('token-antigo')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });
            expect(userEmailConfirmationProvider.invalidate).not.toHaveBeenCalled();

            // Restaura e-mail e simula suspensão concorrente antes do UPDATE
            await usersRepository.update(createdUser.id, { email: 'antigo@vertice.com', isEmailConfirmed: false });
            vi.spyOn(usersRepository, 'confirmEmail').mockImplementationOnce(async () => {
                await usersRepository.updateStatus(createdUser.id, false);
                return false;
            });

            await expect(usersService.confirmEmail('token-antigo')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Sua conta está suspensa. Entre em contato com o administrador.',
            });
        });

        it('SEGURANÇA: deve rejeitar (401) token emitido para e-mail anterior após alteração do endereço do usuário', async () => {
            const realTokenProvider = new JsonWebTokenProvider();
            const serviceWithRealJwt = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider: realTokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
            });

            const createdUser = await usersRepository.create(makeCreateUser({ email: 'antigo@externo.com', isEmailConfirmed: false }));
            const oldEmailToken = realTokenProvider.generateEmailConfirmationToken(createdUser.id, createdUser.email, false);

            await serviceWithRealJwt.updateUser(createdUser.id, { email: 'correto@empresa.com' }, SUPER_ADMIN_ID);

            await expect(serviceWithRealJwt.confirmEmail(oldEmailToken)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token de confirmação inválido ou expirado.',
            });
            expect((await usersRepository.findById(createdUser.id))?.isEmailConfirmed).toBe(false);
        });
    });

    describe('[method]: #resendConfirmEmail', () => {
        it('deve lançar AppError 404 se o usuário autenticado não existir', async () => {
            await expect(usersService.resendConfirmEmail('usuario-inexistente')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
            expect(mailProvider.sendMail).not.toHaveBeenCalled();
        });

        it('deve lançar AppError 400 se o e-mail do usuário já estiver confirmado', async () => {
            const confirmedUser = await usersRepository.create(makeCreateUser({ email: 'confirmado@example.com', isEmailConfirmed: true }));

            await expect(usersService.resendConfirmEmail(confirmedUser.id)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Este e-mail já foi confirmado anteriormente.',
            });
            expect(tokenProvider.generateEmailConfirmationToken).not.toHaveBeenCalled();
            expect(mailProvider.sendMail).not.toHaveBeenCalled();
        });

        it('deve gerar novo token vinculado ao e-mail e enviar a confirmação para o usuário autenticado pendente', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));
            const spyFunc = vi.spyOn(tokenProvider, 'generateEmailConfirmationToken');

            await usersService.resendConfirmEmail(createdUser.id);

            expect(spyFunc).toHaveBeenCalledWith(createdUser.id, createdUser.email, false);
            expect(mailProvider.sendMail).toHaveBeenCalledWith(createdUser.email, 'Confirmação de E-mail', undefined, {
                template: {
                    name: 'user-email-confirmation',
                    data: {
                        name: `${createdUser.firstName} ${createdUser.lastName}`.trim(),
                        confirmationUrl: expect.stringContaining(`${env.FRONTEND_URL}/confirmar-email?token=email-confirmation-token`),
                    },
                },
            });
        });
    });

    describe('[method]: #avatars (setOwnAvatar, removeOwnAvatar, updateUserAvatar, removeUserAvatar)', () => {
        const OWN_AVATAR_UPLOAD_ID = '11111111-1111-4111-8111-111111111111';
        const PREVIOUS_AVATAR_UPLOAD_ID = '22222222-2222-4222-8222-222222222222';
        const RELEASED_REF = {
            id: PREVIOUS_AVATAR_UPLOAD_ID,
            storageDriver: 'local' as const,
            storageKey: 'user_avatar/2026/12/previous.png',
        };

        function createServices() {
            const uploadsService = {
                claimUpload: vi.fn(async (params: { uploadId: string; actorId: string; ownerEntityId: string }) => ({
                    id: params.uploadId,
                    uploadedById: params.actorId,
                    ownerEntityType: 'user',
                    ownerEntityId: params.ownerEntityId,
                })),
                releaseUpload: vi.fn().mockResolvedValue(RELEASED_REF),
                deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
            };
            const auditLogger: IAuditLogger = {
                record: vi.fn().mockResolvedValue(undefined),
                recordBestEffort: vi.fn().mockResolvedValue(undefined),
            };

            const service = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                auditLogger,
                uploadsService: uploadsService as unknown as IUserAvatarUploadManager,
            });

            return { service, uploadsService, auditLogger };
        }

        it('deve retornar 500 UPLOAD_SERVICE_UNAVAILABLE nas rotas de avatar quando uploadsService não estiver configurado', async () => {
            const user = await usersRepository.create(makeCreateUser());

            await expect(usersService.setOwnAvatar(user.id, OWN_AVATAR_UPLOAD_ID)).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });
            await expect(usersService.removeOwnAvatar(user.id)).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });
        });

        it('deve definir o próprio avatar usando o usuário autenticado como ator do upload', async () => {
            const user = await usersRepository.create(makeCreateUser());
            const { service, uploadsService, auditLogger } = createServices();

            const result = await service.setOwnAvatar(user.id, OWN_AVATAR_UPLOAD_ID);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: OWN_AVATAR_UPLOAD_ID,
                    actorId: user.id,
                    expectedPurpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: user.id,
                },
                undefined,
            );
            expect(result.avatarUploadId).toBe(OWN_AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${OWN_AVATAR_UPLOAD_ID}/content`);
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: user.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_UPDATED,
                    metadata: { avatarUploadId: OWN_AVATAR_UPLOAD_ID, replacedPrevious: false, updatedBySelf: true },
                }),
                undefined,
            );
        });

        it('deve remover o próprio avatar liberando o upload anterior', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const { service, uploadsService, auditLogger } = createServices();

            const result = await service.removeOwnAvatar(user.id);

            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: user.id,
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(RELEASED_REF);
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: user.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_REMOVED,
                    metadata: { previousAvatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID, updatedBySelf: true },
                }),
                undefined,
            );
            expect(result.avatarUrl).toBeNull();
            expect((await usersRepository.findById(user.id))?.avatarUploadId).toBeNull();
        });

        it('updateUserAvatar deve validar ator, existência do alvo e permissões antes de alterar o avatar', async () => {
            const { service, uploadsService } = createServices();
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser());
            const superAdminTarget = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(service.updateUserAvatar(target.id, OWN_AVATAR_UPLOAD_ID, '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(service.updateUserAvatar('usuario-inexistente', OWN_AVATAR_UPLOAD_ID, actor.id)).rejects.toMatchObject({ statusCode: 404 });
            await expect(service.updateUserAvatar(superAdminTarget.id, OWN_AVATAR_UPLOAD_ID, actor.id)).rejects.toMatchObject({ statusCode: 403 });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();

            vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
                if (userId === actor.id) return ['users:update', 'users:show'];
                return ['users:show', 'finance:approve'];
            });

            await expect(service.updateUserAvatar(target.id, OWN_AVATAR_UPLOAD_ID, actor.id)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.',
            });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
        });

        it('updateUserAvatar deve permitir alteração administrativa quando o ator cobre as permissões do alvo', async () => {
            const { service, uploadsService, auditLogger } = createServices();
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser());

            vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
                if (userId === actor.id) return ['users:update', 'users:show'];
                return ['users:show'];
            });

            const result = await service.updateUserAvatar(target.id, OWN_AVATAR_UPLOAD_ID, actor.id);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: OWN_AVATAR_UPLOAD_ID,
                    actorId: actor.id,
                    expectedPurpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: target.id,
                },
                undefined,
            );
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: actor.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_UPDATED,
                    entityId: target.id,
                    metadata: { avatarUploadId: OWN_AVATAR_UPLOAD_ID, replacedPrevious: false, updatedBySelf: false },
                }),
                undefined,
            );
            expect(result.avatarUrl).toBe(`/api/uploads/${OWN_AVATAR_UPLOAD_ID}/content`);
        });

        it('removeUserAvatar deve validar ator, alvo e autorização e remover o avatar do alvo', async () => {
            const { service, uploadsService } = createServices();
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const superAdminTarget = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(service.removeUserAvatar(target.id, '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(service.removeUserAvatar('usuario-inexistente', actor.id)).rejects.toMatchObject({ statusCode: 404 });
            await expect(service.removeUserAvatar(superAdminTarget.id, actor.id)).rejects.toMatchObject({ statusCode: 403 });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();

            // Alvo gerenciando o próprio avatar é permitido sem consultar cobertura de permissões
            const ownResult = await service.removeUserAvatar(target.id, target.id);
            expect(ownResult.avatarUrl).toBeNull();
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
        });
    });

    describe('[method]: #professionalCouncilDocument (updateUserProfessionalCouncilDocument, removeUserProfessionalCouncilDocument)', () => {
        const DOCUMENT_UPLOAD_ID = '11111111-1111-4111-8111-111111111111';

        function createServices() {
            const releasedRef = {
                id: DOCUMENT_UPLOAD_ID,
                storageDriver: 'local' as const,
                storageKey: 'professional_council_document/2026/12/document.pdf',
            };
            const uploadsService = {
                claimUpload: vi.fn(async (params: { uploadId: string; actorId: string; ownerEntityId: string }) => ({
                    id: params.uploadId,
                    uploadedById: params.actorId,
                    ownerEntityType: 'user',
                    ownerEntityId: params.ownerEntityId,
                })),
                releaseUpload: vi.fn().mockResolvedValue(releasedRef),
                deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
            };
            const auditLogger = {
                record: vi.fn().mockResolvedValue(undefined),
                recordBestEffort: vi.fn().mockResolvedValue(undefined),
            };
            const service = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                auditLogger: auditLogger as unknown as IAuditLogger,
                uploadsService: uploadsService as unknown as IUserAvatarUploadManager,
            });
            return { service, uploadsService, auditLogger };
        }

        it('deve validar ator, existência do alvo e permissões antes de vincular ou remover documento', async () => {
            const { service, uploadsService } = createServices();
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser());
            const superAdminTarget = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(
                service.updateUserProfessionalCouncilDocument(target.id, DOCUMENT_UPLOAD_ID, ''),
            ).rejects.toMatchObject({ statusCode: 401 });
            await expect(
                service.updateUserProfessionalCouncilDocument('usuario-inexistente', DOCUMENT_UPLOAD_ID, actor.id),
            ).rejects.toMatchObject({ statusCode: 404 });
            await expect(
                service.updateUserProfessionalCouncilDocument(superAdminTarget.id, DOCUMENT_UPLOAD_ID, actor.id),
            ).rejects.toMatchObject({ statusCode: 403 });
            await expect(
                service.removeUserProfessionalCouncilDocument(target.id, ''),
            ).rejects.toMatchObject({ statusCode: 401 });
            await expect(
                service.removeUserProfessionalCouncilDocument('usuario-inexistente', actor.id),
            ).rejects.toMatchObject({ statusCode: 404 });
            await expect(
                service.removeUserProfessionalCouncilDocument(superAdminTarget.id, actor.id),
            ).rejects.toMatchObject({ statusCode: 403 });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
        });

        it('deve permitir que o próprio alvo vincule e remova o documento', async () => {
            const { service, uploadsService } = createServices();
            const target = await usersRepository.create(makeCreateUser());

            const updated = await service.updateUserProfessionalCouncilDocument(
                target.id,
                DOCUMENT_UPLOAD_ID,
                target.id,
            );
            expect(updated.professionalCouncilDocumentUrl).toBe(
                `/api/uploads/${DOCUMENT_UPLOAD_ID}/content`,
            );
            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                expect.objectContaining({
                    expectedPurpose: 'professional_council_document',
                    ownerEntityType: 'user',
                    ownerEntityId: target.id,
                }),
                undefined,
            );

            const removed = await service.removeUserProfessionalCouncilDocument(target.id, target.id);
            expect(removed.professionalCouncilDocumentUrl).toBeNull();
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: DOCUMENT_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
        });
    });

    describe('[method]: #deleteUser com avatar', () => {
        it('deve liberar o avatar do usuário excluído dentro da transação e remover o objeto após commit', async () => {
            const releasedRef = {
                id: '22222222-2222-4222-8222-222222222222',
                storageDriver: 'local' as const,
                storageKey: 'user_avatar/2026/12/previous.png',
            };
            const uploadsService = {
                claimUpload: vi.fn(),
                releaseUpload: vi.fn().mockResolvedValue(releasedRef),
                deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
            };
            const service = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                uploadsService: uploadsService as unknown as IUserAvatarUploadManager,
            });

            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const target = await usersRepository.create(makeCreateUser({ avatarUploadId: releasedRef.id }));
            const spyDelete = vi.spyOn(usersRepository, 'delete');

            await service.deleteUser(target.id, actor.id);

            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: releasedRef.id,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(releasedRef);
            expect(spyDelete).toHaveBeenCalledWith(target.id, undefined);
            expect(vi.mocked(uploadsService.deleteObjectAfterCommit).mock.invocationCallOrder[0]).toBeGreaterThan(spyDelete.mock.invocationCallOrder[0]);
            expect(await usersRepository.findById(target.id)).toBeNull();
        });

        it('deve chamar deleteObjectAfterCommit(null) sem liberar upload quando o usuário excluído não possui avatar', async () => {
            const uploadsService = {
                claimUpload: vi.fn(),
                releaseUpload: vi.fn(),
                deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
            };
            const service = new UserService({
                userRepository: usersRepository,
                hashProvider,
                tokenProvider,
                mailProvider,
                userPermissionsProvider,
                userSessionRevocationProvider,
                refreshTokenRepository,
                loginAttemptsRepository,
                userEmailConfirmationProvider,
                uploadsService: uploadsService as unknown as IUserAvatarUploadManager,
            });

            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const target = await usersRepository.create(makeCreateUser({ avatarUploadId: null }));

            await service.deleteUser(target.id, actor.id);

            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(await usersRepository.findById(target.id)).toBeNull();
        });
    });
});
