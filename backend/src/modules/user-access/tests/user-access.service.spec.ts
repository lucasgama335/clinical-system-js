/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppError } from '@/common/exceptions/AppError';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { InMemoryUserDepartmentsRepository } from '@/modules/departments/tests/repositories/in-memory-user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserAccessService } from '../user-access.service';
import { InMemoryUserDeniedPermissionsRepository } from './repositories/in-memory-user-denied-permissions.repository';
import { InMemoryUserPermissionsRepository } from './repositories/in-memory-user-permissions.repository';

const SUPER_ADMIN_ID = 'super-admin';

describe('[UNIT TEST]: Módulo de User Access - Service', () => {
    let usersRepository: InMemoryUsersRepository;
    let userPermissionsRepository: InMemoryUserPermissionsRepository;
    let userDeniedPermissionsRepository: InMemoryUserDeniedPermissionsRepository;
    let userDepartmentsRepository: InMemoryUserDepartmentsRepository;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let mockUserPermissionsProvider: IUserPermissionsProvider;

    let userAccessService: UserAccessService;

    beforeEach(() => {
        usersRepository = new InMemoryUsersRepository();
        userPermissionsRepository = new InMemoryUserPermissionsRepository();
        userDeniedPermissionsRepository = new InMemoryUserDeniedPermissionsRepository();
        userDepartmentsRepository = new InMemoryUserDepartmentsRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);

        userPermissionsRepository.userDeniedPermissionsMap = userDeniedPermissionsRepository.userDeniedPermissionsMap;
        userPermissionsRepository.userDepartmentsMap = userDepartmentsRepository.userDepartmentsMap;

        mockUserPermissionsProvider = {
            invalidatePermissions: vi.fn(),
            invalidatePermissionsForUsers: vi.fn(),
            getAffectedUserIdsByDepartment: vi.fn(),
            getAffectedUserIdsByPermission: vi.fn(),
            getPermissions: vi.fn().mockResolvedValue(['*']),
            invalidatePermissionsByDepartment: vi.fn(),
            invalidatePermissionsByPermission: vi.fn(),
        };

        userAccessService = new UserAccessService(
            usersRepository,
            userPermissionsRepository,
            userDeniedPermissionsRepository,
            mockUserPermissionsProvider,
            userDepartmentsRepository,
            auditLogsService,
        );
    });

    describe('[security]: fail-closed para actorId vazio', () => {
        it('deve lançar AppError 401 quando actorId vier vazio em qualquer mutação administrativa de acessos', async () => {
            const target = await usersRepository.create(makeCreateUser());

            await expect(userAccessService.setUserPermissions(target.id, [], '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.addUserPermission(target.id, 'perm-1', '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.removeUserPermission(target.id, 'perm-1', '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.setUserDeniedPermissions(target.id, [], '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.addUserDeniedPermission(target.id, 'perm-1', '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.removeUserDeniedPermission(target.id, 'perm-1', '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.setUserDepartments(target.id, [], '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.addUserDepartment(target.id, 'dep-1', '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(userAccessService.removeUserDepartment(target.id, 'dep-1', '')).rejects.toMatchObject({ statusCode: 401 });
        });
    });

    describe('[method]: #getUserAccess', () => {
        it('deve lançar AppError 404 se o usuário não existir', async () => {
            await expect(userAccessService.getUserAccess('id-inexistente')).rejects.toMatchObject({
                statusCode: 404,
            });
        });

        it('deve retornar a visão completa de acessos calculando permissões efetivas em memória sem query extra para usuário comum', async () => {
            const user = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            userPermissionsRepository.users.push(user as any);

            const perm1 = { id: 'perm-1', code: 'users:show', description: 'Ver', createdAt: new Date(), updatedAt: new Date() };
            const perm2 = { id: 'perm-2', code: 'users:create', description: 'Criar', createdAt: new Date(), updatedAt: new Date() };
            const perm3 = { id: 'perm-3', code: 'users:delete', description: 'Deletar', createdAt: new Date(), updatedAt: new Date() };
            userPermissionsRepository.permissions.push(perm1, perm2, perm3);
            userDeniedPermissionsRepository.permissions.push(perm1, perm2, perm3);

            userPermissionsRepository.userPermissionsMap.set(user.id, ['perm-1']);
            userDepartmentsRepository.userDepartmentsMap.set(user.id, ['dep-1']);
            userPermissionsRepository.departmentPermissionsMap.set('dep-1', ['perm-2', 'perm-3']);
            userDeniedPermissionsRepository.userDeniedPermissionsMap.set(user.id, ['perm-3']);

            const spyGetPermissionsByUserId = vi.spyOn(userPermissionsRepository, 'getPermissionsByUserId');

            const overview = await userAccessService.getUserAccess(user.id);

            expect(overview.user).not.toHaveProperty('passwordHash');
            expect(overview.departments).toHaveLength(1);
            expect(overview.directPermissions.map((p) => p.id)).toEqual(['perm-1']);
            expect(overview.departmentPermissions.map((p) => p.id)).toEqual(['perm-2', 'perm-3']);
            expect(overview.deniedPermissions.map((p) => p.id)).toEqual(['perm-3']);
            expect(overview.effectivePermissions.map((p) => p.id)).toEqual(['perm-1', 'perm-2']);
            expect(spyGetPermissionsByUserId).not.toHaveBeenCalled();
        });

        it('deve retornar listas vazias de exceções sem consultar overrides e carregar departamentos e catálogo completo para Super Admin', async () => {
            const superAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            userPermissionsRepository.users.push(superAdmin as any);

            const perm1 = { id: 'perm-1', code: 'users:show', description: 'Ver', createdAt: new Date(), updatedAt: new Date() };
            const perm2 = { id: 'perm-2', code: 'patients:delete', description: 'Excluir', createdAt: new Date(), updatedAt: new Date() };
            userPermissionsRepository.permissions.push(perm1, perm2);
            userDeniedPermissionsRepository.permissions.push(perm1, perm2);

            // Mesmo se existirem registros legados de overrides no banco, eles são ignorados para Super Admin
            userPermissionsRepository.userPermissionsMap.set(superAdmin.id, ['perm-1']);
            userDeniedPermissionsRepository.userDeniedPermissionsMap.set(superAdmin.id, ['perm-2']);
            userDepartmentsRepository.userDepartmentsMap.set(superAdmin.id, ['dep-cardio']);

            const spyDirect = vi.spyOn(userPermissionsRepository, 'getDirectPermissionsByUserId');
            const spyDeptPerms = vi.spyOn(userPermissionsRepository, 'getDepartmentPermissionsByUserId');
            const spyDenied = vi.spyOn(userDeniedPermissionsRepository, 'getRawDeniedPermissions');

            const overview = await userAccessService.getUserAccess(superAdmin.id);

            expect(overview.user).not.toHaveProperty('passwordHash');
            expect(overview.isSuperUser).toBe(true);
            expect(overview.departments.map((d) => d.id)).toEqual(['dep-cardio']);
            expect(overview.directPermissions).toEqual([]);
            expect(overview.departmentPermissions).toEqual([]);
            expect(overview.deniedPermissions).toEqual([]);
            expect(overview.effectivePermissions.map((p) => p.id)).toEqual(['perm-1', 'perm-2']);
            expect(spyDirect).not.toHaveBeenCalled();
            expect(spyDeptPerms).not.toHaveBeenCalled();
            expect(spyDenied).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #setUserPermissions', () => {
        it('deve lançar AppError 404 se o usuário não for encontrado no banco de dados ou se setPermissions retornar null', async () => {
            await expect(userAccessService.setUserPermissions('id-inexistente', ['perm-1'], SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(userAccessService.setUserPermissions('id-inexistente', ['perm-1'], SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado na base de dados',
            });

            const existing = await usersRepository.create(makeCreateUser());
            vi.spyOn(userPermissionsRepository, 'setPermissions').mockResolvedValueOnce(null);

            await expect(userAccessService.setUserPermissions(existing.id, [], SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado na base de dados',
            });
        });

        it('deve lançar AppError 400 se algum ID de permissão enviado não existir no banco de dados', async () => {
            const createdUser = await usersRepository.create(makeCreateUser());

            userPermissionsRepository.permissions.push({
                id: 'perm-valida-123',
                code: 'users:manage',
                description: 'Manage users',
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            await expect(userAccessService.setUserPermissions(createdUser.id, ['perm-valida-123', 'perm-invalida-999'], SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Um ou mais IDs de permissão informados são inválidos ou não existem.',
            });
        });

        it('deve atribuir as permissões com sucesso, invalidar o cache e retornar os dados sanitizados', async () => {
            const createdUser = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(createdUser as any);

            userPermissionsRepository.permissions.push(
                { id: 'perm-1', code: 'users:read', description: 'Ver usuários', createdAt: new Date(), updatedAt: new Date() },
                { id: 'perm-2', code: 'users:write', description: 'Criar usuários', createdAt: new Date(), updatedAt: new Date() },
            );

            const grantedById = 'admin-123';
            const result = await userAccessService.setUserPermissions(createdUser.id, ['perm-1', 'perm-2'], grantedById);

            expect(result).toHaveProperty('id', createdUser.id);
            expect(result).not.toHaveProperty('passwordHash');
            expect(result.permissions).toHaveLength(2);
            expect(result.permissions[0].code).toBe('users:read');

            const savedPerms = await userPermissionsRepository.getPermissionsByUserId(createdUser.id);
            expect(savedPerms.map((p) => p.id)).toEqual(['perm-1', 'perm-2']);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledWith(createdUser.id);
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não invalidar cache caso auditLogger.record falhe ao conceder permissões', async () => {
            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit DB failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new UserAccessService(
                usersRepository,
                userPermissionsRepository,
                userDeniedPermissionsRepository,
                mockUserPermissionsProvider,
                userDepartmentsRepository,
                failingAuditLogger,
            );

            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            userPermissionsRepository.permissions.push({ id: 'perm-1', code: 'users:read', description: 'Ver', createdAt: new Date(), updatedAt: new Date() });

            await expect(serviceWithFailingAudit.setUserPermissions(target.id, ['perm-1'], SUPER_ADMIN_ID)).rejects.toThrow('Audit DB failure');
            expect(mockUserPermissionsProvider.invalidatePermissions).not.toHaveBeenCalled();
        });

        it('🔒 anti-escalação: deve bloquear não-super-admin de alterar suas próprias permissões', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            userPermissionsRepository.permissions.push({ id: 'perm-1', code: 'users:read', description: 'Ver', createdAt: new Date(), updatedAt: new Date() });

            await expect(userAccessService.setUserPermissions(actor.id, ['perm-1'], actor.id)).rejects.toMatchObject({
                statusCode: 403,
            });
        });

        it('🔒 anti-escalação: deve bloquear não-super-admin de conceder permissão que ele mesmo não possui', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const target = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            userPermissionsRepository.permissions.push({ id: 'perm-secret', code: 'permissions:delete', description: 'Deletar', createdAt: new Date(), updatedAt: new Date() });
            vi.spyOn(mockUserPermissionsProvider, 'getPermissions').mockResolvedValue(['user-access:manage']);

            await expect(userAccessService.setUserPermissions(target.id, ['perm-secret'], actor.id)).rejects.toMatchObject({
                statusCode: 403,
            });
        });

        it('🔒 anti-escalação: deve bloquear não-super-admin de alterar acessos de um Super Admin', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const superAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));

            await expect(userAccessService.setUserPermissions(superAdmin.id, [], actor.id)).rejects.toMatchObject({
                statusCode: 403,
            });
        });
    });

    describe('[methods]: #addUserPermission & #removeUserPermission', () => {
        it('deve adicionar e remover uma única permissão com auditoria e invalidação de cache', async () => {
            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            userPermissionsRepository.permissions.push({ id: 'perm-1', code: 'users:read', description: 'Ver', createdAt: new Date(), updatedAt: new Date() });

            const added = await userAccessService.addUserPermission(target.id, 'perm-1', SUPER_ADMIN_ID);
            expect(added.permissions.map((p) => p.id)).toEqual(['perm-1']);

            const removed = await userAccessService.removeUserPermission(target.id, 'perm-1', SUPER_ADMIN_ID);
            expect(removed.permissions).toHaveLength(0);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(2);
            expect(auditLogsRepository.items.map((item) => item.action)).toEqual([AUDIT_ACTIONS.USER_ACCESS_PERMISSION_ADDED, AUDIT_ACTIONS.USER_ACCESS_PERMISSION_REMOVED]);
        });

        it('AUDITORIA (sem eventos fantasma): não deve gravar auditoria nem invalidar cache em adição duplicada ou remoção de permissão inexistente', async () => {
            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            userPermissionsRepository.permissions.push({ id: 'perm-1', code: 'users:read', description: 'Ver', createdAt: new Date(), updatedAt: new Date() });

            // 1ª adição gera auditoria e invalidação
            await userAccessService.addUserPermission(target.id, 'perm-1', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // 2ª adição idempotente: no-op
            await userAccessService.addUserPermission(target.id, 'perm-1', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Remoção de UUID não vinculado ao usuário: no-op
            await userAccessService.removeUserPermission(target.id, 'perm-nao-vinculada', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);
        });
    });

    describe('[methods]: #setUserDeniedPermissions, #addUserDeniedPermission & #removeUserDeniedPermission', () => {
        it('deve lançar AppError 404 se o usuário não for encontrado no banco de dados', async () => {
            await expect(userAccessService.setUserDeniedPermissions('id-inexistente', ['perm-1'], SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(userAccessService.setUserDeniedPermissions('id-inexistente', ['perm-1'], SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado na base de dados',
            });
        });

        it('deve lançar AppError 400 se algum ID de permissão enviado não existir no banco de dados', async () => {
            const createdUser = await usersRepository.create(makeCreateUser());

            userDeniedPermissionsRepository.permissions.push({
                id: 'perm-valida-123',
                code: 'departments:delete',
                description: 'Deletar departamento',
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            await expect(userAccessService.setUserDeniedPermissions(createdUser.id, ['perm-valida-123', 'perm-invalida-999'], SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Um ou mais IDs de permissão informados são inválidos ou não existem.',
            });
        });

        it('deve atribuir as permissões negadas com sucesso, invalidar o cache e retornar as permissões filtradas (Permitidas - Negadas)', async () => {
            const createdUser = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(createdUser as any);

            const perm1 = { id: 'perm-1', code: 'users:read', description: 'Ver usuários', createdAt: new Date(), updatedAt: new Date() };
            const perm2 = { id: 'perm-2', code: 'users:write', description: 'Criar usuários', createdAt: new Date(), updatedAt: new Date() };

            userPermissionsRepository.permissions.push(perm1, perm2);
            userDeniedPermissionsRepository.permissions.push(perm1, perm2);
            userPermissionsRepository.userPermissionsMap.set(createdUser.id, ['perm-1', 'perm-2']);

            const deniedById = 'admin-123';
            const result = await userAccessService.setUserDeniedPermissions(createdUser.id, ['perm-2'], deniedById);

            expect(result).toHaveProperty('id', createdUser.id);
            expect(result).not.toHaveProperty('passwordHash');
            expect(result.permissions).toHaveLength(1);
            expect(result.permissions[0].code).toBe('users:read');

            const savedDeniedPerms = userDeniedPermissionsRepository.userDeniedPermissionsMap.get(createdUser.id);
            expect(savedDeniedPerms).toEqual(['perm-2']);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledWith(createdUser.id);
        });

        it('AUDITORIA (sem eventos fantasma): addUserDeniedPermission duplicado e removeUserDeniedPermission de vínculo inexistente não devem auditar nem invalidar cache', async () => {
            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            const perm = { id: 'perm-deny-1', code: 'users:delete', description: 'Excluir', createdAt: new Date(), updatedAt: new Date() };
            userPermissionsRepository.permissions.push(perm);
            userDeniedPermissionsRepository.permissions.push(perm);

            await userAccessService.addUserDeniedPermission(target.id, perm.id, SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Adição duplicada: no-op
            await userAccessService.addUserDeniedPermission(target.id, perm.id, SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Remoção de bloqueio inexistente: no-op
            await userAccessService.removeUserDeniedPermission(target.id, 'perm-bloqueio-inexistente', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Remoção real: audita e invalida
            await userAccessService.removeUserDeniedPermission(target.id, perm.id, SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[1].action).toBe(AUDIT_ACTIONS.USER_ACCESS_DENIED_PERMISSION_REMOVED);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(2);
        });
    });

    describe('[methods]: #setUserDepartments, #addUserDepartment & #removeUserDepartment', () => {
        it('deve substituir, adicionar e remover departamentos do usuário invalidando cache', async () => {
            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            usersRepository.validDepartmentIds = new Set(['dep-1', 'dep-2']);

            const setResult = await userAccessService.setUserDepartments(target.id, ['dep-1'], SUPER_ADMIN_ID);
            expect(setResult.departments.map((d) => d.id)).toEqual(['dep-1']);

            const addResult = await userAccessService.addUserDepartment(target.id, 'dep-2', SUPER_ADMIN_ID);
            expect(addResult.departments.map((d) => d.id)).toEqual(['dep-1', 'dep-2']);

            const removeResult = await userAccessService.removeUserDepartment(target.id, 'dep-1', SUPER_ADMIN_ID);
            expect(removeResult.departments.map((d) => d.id)).toEqual(['dep-2']);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(3);
        });

        it('AUDITORIA (sem eventos fantasma): addUserDepartment duplicado e removeUserDepartment de vínculo inexistente não devem auditar nem invalidar cache', async () => {
            const target = await usersRepository.create(makeCreateUser());
            userPermissionsRepository.users.push(target as any);
            usersRepository.validDepartmentIds = new Set(['dep-1']);

            await userAccessService.addUserDepartment(target.id, 'dep-1', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Vínculo duplicado: no-op
            await userAccessService.addUserDepartment(target.id, 'dep-1', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Remoção de departamento não vinculado: no-op
            await userAccessService.removeUserDepartment(target.id, 'dep-nao-vinculado', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(1);

            // Remoção real: audita e invalida
            await userAccessService.removeUserDepartment(target.id, 'dep-1', SUPER_ADMIN_ID);
            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[1].action).toBe(AUDIT_ACTIONS.USER_ACCESS_DEPARTMENT_REMOVED);
            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(2);
        });

        it('🔒 anti-escalação: deve bloquear vínculo de departamento que concede permissão que o ator não possui', async () => {
            const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const target = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            usersRepository.validDepartmentIds = new Set(['dep-admin']);
            usersRepository.departmentPermissionCodesMap.set('dep-admin', ['permissions:delete']);
            vi.spyOn(mockUserPermissionsProvider, 'getPermissions').mockResolvedValue(['user-access:manage']);

            await expect(userAccessService.setUserDepartments(target.id, ['dep-admin'], actor.id)).rejects.toMatchObject({
                statusCode: 403,
            });
        });
    });

    describe('[super-admin]: bloqueio de permissões individuais/negadas e liberação de departamentos', () => {
        const SUPER_ADMIN_OVERRIDE_ERROR = {
            statusCode: 400,
            message: 'Não é permitido gerenciar permissões individuais ou bloqueios para um Super Administrador, pois ele já possui acesso irrestrito.',
        };

        it('deve rejeitar com 400 todas as mutações de permissões diretas e bloqueadas em Super Admin (mesmo com ator Super Admin), sem persistir, invalidar cache ou auditar', async () => {
            const actorSuperAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const targetSuperAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const perm = { id: 'perm-1', code: 'patients:delete', description: 'Excluir', createdAt: new Date(), updatedAt: new Date() };
            userPermissionsRepository.permissions.push(perm);
            userDeniedPermissionsRepository.permissions.push(perm);

            await expect(userAccessService.setUserPermissions(targetSuperAdmin.id, [perm.id], actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);
            await expect(userAccessService.addUserPermission(targetSuperAdmin.id, perm.id, actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);
            await expect(userAccessService.removeUserPermission(targetSuperAdmin.id, perm.id, actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);
            await expect(userAccessService.setUserDeniedPermissions(targetSuperAdmin.id, [perm.id], actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);
            await expect(userAccessService.addUserDeniedPermission(targetSuperAdmin.id, perm.id, actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);
            await expect(userAccessService.removeUserDeniedPermission(targetSuperAdmin.id, perm.id, actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);

            // Auto-operação de Super Admin também é rejeitada com 400
            await expect(userAccessService.addUserDeniedPermission(actorSuperAdmin.id, perm.id, actorSuperAdmin.id)).rejects.toMatchObject(SUPER_ADMIN_OVERRIDE_ERROR);

            expect(userPermissionsRepository.userPermissionsMap.size).toBe(0);
            expect(userDeniedPermissionsRepository.userDeniedPermissionsMap.size).toBe(0);
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(mockUserPermissionsProvider.invalidatePermissions).not.toHaveBeenCalled();
        });

        it('SEGURANÇA (ordem 403 antes de 400): ator não-Super-Admin tentando alterar permissões diretas ou bloqueios de um Super Admin deve continuar recebendo 403', async () => {
            const regularActor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
            const targetSuperAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const perm = { id: 'perm-1', code: 'patients:delete', description: 'Excluir', createdAt: new Date(), updatedAt: new Date() };
            userPermissionsRepository.permissions.push(perm);
            userDeniedPermissionsRepository.permissions.push(perm);

            const expectedForbidden = {
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem gerenciar acessos de um Super Admin.',
            };

            await expect(userAccessService.setUserPermissions(targetSuperAdmin.id, [perm.id], regularActor.id)).rejects.toMatchObject(expectedForbidden);
            await expect(userAccessService.addUserPermission(targetSuperAdmin.id, perm.id, regularActor.id)).rejects.toMatchObject(expectedForbidden);
            await expect(userAccessService.removeUserPermission(targetSuperAdmin.id, perm.id, regularActor.id)).rejects.toMatchObject(expectedForbidden);
            await expect(userAccessService.setUserDeniedPermissions(targetSuperAdmin.id, [perm.id], regularActor.id)).rejects.toMatchObject(expectedForbidden);
            await expect(userAccessService.addUserDeniedPermission(targetSuperAdmin.id, perm.id, regularActor.id)).rejects.toMatchObject(expectedForbidden);
            await expect(userAccessService.removeUserDeniedPermission(targetSuperAdmin.id, perm.id, regularActor.id)).rejects.toMatchObject(expectedForbidden);
        });

        it('deve continuar permitindo setUserDepartments, addUserDepartment e removeUserDepartment em Super Admin quando o ator também for Super Admin', async () => {
            const actorSuperAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            const targetSuperAdmin = await usersRepository.create(makeCreateUser({ isSuperUser: true }));
            userPermissionsRepository.users.push(targetSuperAdmin as any);
            usersRepository.validDepartmentIds = new Set(['dep-cardio', 'dep-clinica']);

            const setRes = await userAccessService.setUserDepartments(targetSuperAdmin.id, ['dep-cardio'], actorSuperAdmin.id);
            expect(setRes.departments.map((d) => d.id)).toEqual(['dep-cardio']);

            const addRes = await userAccessService.addUserDepartment(targetSuperAdmin.id, 'dep-clinica', actorSuperAdmin.id);
            expect(addRes.departments.map((d) => d.id)).toEqual(['dep-cardio', 'dep-clinica']);

            const removeRes = await userAccessService.removeUserDepartment(targetSuperAdmin.id, 'dep-cardio', actorSuperAdmin.id);
            expect(removeRes.departments.map((d) => d.id)).toEqual(['dep-clinica']);

            expect(mockUserPermissionsProvider.invalidatePermissions).toHaveBeenCalledTimes(3);
            expect(auditLogsRepository.items.map((item) => item.action)).toEqual([
                AUDIT_ACTIONS.USER_ACCESS_DEPARTMENTS_SET,
                AUDIT_ACTIONS.USER_ACCESS_DEPARTMENT_ADDED,
                AUDIT_ACTIONS.USER_ACCESS_DEPARTMENT_REMOVED,
            ]);
        });
    });

    it('🔒 anti-sabotagem: deve bloquear não-super-admin de negar permissão ou alterar departamentos de um usuário com permissões que o ator não possui', async () => {
        const actor = await usersRepository.create(makeCreateUser({ isSuperUser: false }));
        const manager = await usersRepository.create(makeCreateUser({ isSuperUser: false }));

        const permShow = { id: 'perm-show', code: 'users:show', description: 'Ver', createdAt: new Date(), updatedAt: new Date() };
        userPermissionsRepository.permissions.push(permShow);
        userDeniedPermissionsRepository.permissions.push(permShow);
        usersRepository.validDepartmentIds.add('dep-ops');
        userDepartmentsRepository.userDepartmentsMap.set(manager.id, ['dep-ops']);

        vi.mocked(mockUserPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
            if (userId === actor.id) return ['user-access:manage', 'users:show'];
            if (userId === manager.id) return ['users:show', 'finance:approve'];
            return [];
        });

        await expect(userAccessService.addUserDeniedPermission(manager.id, 'perm-show', actor.id)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.',
        });

        await expect(userAccessService.removeUserDepartment(manager.id, 'dep-ops', actor.id)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.',
        });

        expect(userDeniedPermissionsRepository.userDeniedPermissionsMap.get(manager.id)).toBeUndefined();
        expect(userDepartmentsRepository.userDepartmentsMap.get(manager.id)).toEqual(['dep-ops']);
        expect(mockUserPermissionsProvider.invalidatePermissions).not.toHaveBeenCalled();
    });
});
