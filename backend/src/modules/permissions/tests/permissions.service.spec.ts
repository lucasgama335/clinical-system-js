import { AppError } from '@/common/exceptions/AppError';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PermissionsService } from '../permissions.service';
import { IPermissionsRepository } from '../repositories/permissions.repository';
import { CreatePermissionDTO, UpdatePermissionDTO } from '../types/permissions.types';
import { InMemoryPermissionsRepository } from './repositories/in-memory-permissions.repository';

const SUPER_ADMIN_ID = 'super-admin-1';

describe('[UNIT TEST]: Módulo de Permissões - Service', () => {
    let permissionsRepository: IPermissionsRepository;
    let mockUserPermissionsProvider: IUserPermissionsProvider;
    let permissionsService: PermissionsService;

    beforeEach(() => {
        permissionsRepository = new InMemoryPermissionsRepository();

        mockUserPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue(['*']),
            invalidatePermissionsByDepartment: vi.fn(),
            invalidatePermissionsByPermission: vi.fn(),
            invalidatePermissions: vi.fn(),
            invalidatePermissionsForUsers: vi.fn(),
            getAffectedUserIdsByDepartment: vi.fn().mockResolvedValue([]),
            getAffectedUserIdsByPermission: vi.fn().mockResolvedValue([]),
        };

        permissionsService = new PermissionsService(permissionsRepository, mockUserPermissionsProvider);
    });

    describe('[security]: fail-closed para actorId vazio', () => {
        it('deve lançar AppError 401 quando actorId vier vazio em create, update ou delete', async () => {
            const existing = await permissionsRepository.create({ code: 'users:show', description: 'Ver usuários' });

            await expect(permissionsService.create({ code: 'users:export', description: 'Exportar usuários' }, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(permissionsService.update(existing.id, { description: 'Nova descrição' }, '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(permissionsService.delete(existing.id, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });
    });

    describe('[method]: #list', () => {
        it('deve calcular o totalPages corretamente, retornando 1 quando o total de itens for 0', async () => {
            const page = 1;
            const limit = 1;

            const results = await permissionsService.list(page, limit);

            expect(results).toHaveProperty('meta.totalPages');
            expect(results.meta.totalPages).toBe(1);
        });

        it('deve paginar os departamentos corretamente respeitando o limite e o total de registros', async () => {
            const page = 1;
            const limit = 2;

            await permissionsRepository.create({ code: 'users:show', description: 'Ver usuário' });
            await permissionsRepository.create({ code: 'users:create', description: 'Criar usuário' });
            await permissionsRepository.create({ code: 'users:update', description: 'Atualizar usuário' });

            const result = await permissionsService.list(page, limit);

            expect(result.permissions).toHaveLength(2);
            expect(result).toHaveProperty('meta.total');
            expect(result.meta.total).toBe(3);
        });

        it('deve calcular os parâmetros do meta corretamente com alto volume de dados', async () => {
            const page = 2;
            const limit = 10;
            const totalRegisters = 50;

            for (let i = 0; i < totalRegisters; i++) {
                await permissionsService.create(
                    {
                        code: `code-${i}`,
                        description: 'tes de código',
                    },
                    SUPER_ADMIN_ID,
                );
            }

            const results = await permissionsService.list(page, limit);
            const totalPages = Math.ceil(totalRegisters / limit) || 1;

            expect(results).toHaveProperty('meta.totalPages');
            expect(results.meta.totalPages).toBe(totalPages);
            expect(results.meta.total).toBe(totalRegisters);
        });

        it('deve filtrar os departamentos pelo nome ignorando maiúsculas e minúsculas', async () => {
            await permissionsRepository.create({ code: 'users:create', description: 'teste' });
            await permissionsRepository.create({ code: 'permissions:create', description: 'teste' });
            await permissionsRepository.create({ code: 'permissions:update', description: 'teste' });

            const result = await permissionsService.list(1, 10, { code: 'permissions' });

            expect(result.permissions).toHaveLength(2);
            expect(result.meta.total).toBe(2);
        });

        it('deve filtrar os departamentos por intervalo de data de criação', async () => {
            vi.useFakeTimers();

            vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'));
            await permissionsRepository.create({ code: 'users:create', description: 'teste' });

            vi.setSystemTime(new Date('2026-06-01T10:00:00.000Z'));
            await permissionsRepository.create({ code: 'permissions:create', description: 'teste' });

            vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
            await permissionsRepository.create({ code: 'permissions:update', description: 'teste' });

            vi.useRealTimers();

            const filters = {
                startDate: new Date('2026-02-01T00:00:00.000Z'),
                endDate: new Date('2026-11-30T23:59:59.000Z'),
            };

            const result = await permissionsService.list(1, 10, filters);

            expect(result.permissions).toHaveLength(1);
            expect(result.permissions[0].code).toBe('permissions:create');
            expect(result.meta.total).toBe(1);
        });

        it('deve recalcular o totalPages corretamente quando um filtro é aplicado', async () => {
            await permissionsRepository.create({ code: 'users:create', description: 'teste' });
            await permissionsRepository.create({ code: 'permissions:create', description: 'teste' });
            await permissionsRepository.create({ code: 'permissions:update', description: 'teste' });
            await permissionsRepository.create({ code: 'permissions:delete', description: 'teste' });
            await permissionsRepository.create({ code: 'departments:show', description: 'teste' });

            const result = await permissionsService.list(1, 2, { code: 'permissions' });

            expect(result.meta.total).toBe(3);
            expect(result.meta.totalPages).toBe(2);
            expect(result.permissions).toHaveLength(2);
        });
    });

    describe('[method]: #listCatalog', () => {
        it('ordena por código, pagina e calcula metadados com totalPages mínimo 1 quando vazio', async () => {
            const empty = await permissionsService.listCatalog(1, 25);
            expect(empty).toEqual({
                permissions: [],
                meta: { page: 1, limit: 25, total: 0, totalPages: 1 },
                resources: [],
            });

            await permissionsRepository.create({ code: 'users:show', description: 'Ver usuários' });
            await permissionsRepository.create({ code: 'departments:show', description: 'Ver departamentos' });
            await permissionsRepository.create({ code: 'financial:show', description: 'Ver financeiro' });

            const pageTwo = await permissionsService.listCatalog(2, 2);
            expect(pageTwo.permissions.map((item) => item.code)).toEqual(['users:show']);
            expect(pageTwo.meta).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
            expect(pageTwo.resources).toEqual([
                { resource: 'departments', total: 1 },
                { resource: 'financial', total: 1 },
                { resource: 'users', total: 1 },
            ]);
        });

        it('busca por código ou descrição sem diferenciar maiúsculas e mantém contagens de todos os recursos', async () => {
            await permissionsRepository.create({ code: 'users:show', description: 'Ver usuários' });
            await permissionsRepository.create({ code: 'financial:show', description: 'Ver financeiro' });
            await permissionsRepository.create({ code: 'reports:view', description: 'Relatório financeiro consolidado' });
            await permissionsRepository.create({ code: 'patients:show', description: 'Ver pacientes' });

            const result = await permissionsService.listCatalog(1, 25, { search: 'FINANCEIRO' });

            expect(result.permissions.map((item) => item.code)).toEqual([
                'financial:show',
                'reports:view',
            ]);
            expect(result.meta.total).toBe(2);
            expect(result.resources).toEqual([
                { resource: 'financial', total: 1 },
                { resource: 'reports', total: 1 },
            ]);
        });

        it('aplica filtro de recurso à lista, mas preserva as contagens dos demais recursos para a busca atual', async () => {
            await permissionsRepository.create({ code: 'financial:create', description: 'Criar financeiro' });
            await permissionsRepository.create({ code: 'financial:show', description: 'Ver financeiro' });
            await permissionsRepository.create({ code: 'reports:view', description: 'Relatório financeiro' });
            await permissionsRepository.create({ code: 'users:show', description: 'Ver usuários' });

            const result = await permissionsService.listCatalog(1, 25, {
                search: 'financeiro',
                resource: 'financial',
            });

            expect(result.permissions.map((item) => item.code)).toEqual([
                'financial:create',
                'financial:show',
            ]);
            expect(result.meta).toEqual({ page: 1, limit: 25, total: 2, totalPages: 1 });
            expect(result.resources).toEqual([
                { resource: 'financial', total: 2 },
                { resource: 'reports', total: 1 },
            ]);
        });
    });

    describe('[method]: #show', () => {
        it('deve lançar AppError 404 quando a permissão não for encontrada', async () => {
            const nonExistentId = 'id-inexistente';

            await expect(permissionsService.show(nonExistentId)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.show(nonExistentId)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Permissão não encontrada em nossa base de dados.',
            });
        });

        it('deve retornar a permissão quando ela existir no banco', async () => {
            const createdPermission = await permissionsRepository.create({
                id: 'id-teste-banco',
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const result = await permissionsService.show(createdPermission.id);

            expect(result).not.toBeNull();
            expect(result).toHaveProperty('id');
            expect(result.id).toBe(createdPermission.id);
            expect(result).toHaveProperty('code');
            expect(result.code).toBe(createdPermission.code);
        });
    });

    describe('[method]: #create', () => {
        it('deve lançar AppError 409 quando tentar criar uma nova permissão com code já existente.', async () => {
            await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });
            const createPermissionDTO: CreatePermissionDTO = {
                code: 'permissions:create',
                description: 'teste de descrição.',
            };

            await expect(permissionsService.create(createPermissionDTO, SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.create(createPermissionDTO, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: 'Já existe uma permissão vinculada a esse code.',
            });
        });

        it('deve retornar a permissão ao ser criada com sucesso.', async () => {
            const createPermissionDTO: CreatePermissionDTO = {
                code: 'permissions:create',
                description: 'teste de descrição.',
            };

            const createdPermission = await permissionsService.create(createPermissionDTO, SUPER_ADMIN_ID);

            expect(createdPermission).toBeTypeOf('object');
            expect(createdPermission).not.toBeNull();
            expect(createdPermission).toHaveProperty('code');
            expect(createdPermission.code).toBe(createPermissionDTO.code);
        });
    });

    describe('[method]: #update', () => {
        it('deve lançar AppError 400 quando for enviado um objeto vazio para atualização.', async () => {
            await expect(permissionsService.update('', {}, SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.update('', {}, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Nenhum campo foi enviado para atualização.',
            });
        });

        it('deve lançar AppError 404 quando tentar atualizar uma permissão que não existe.', async () => {
            const updatePermissionDTO: UpdatePermissionDTO = {
                code: 'permissions:create',
                description: 'teste de descrição.',
            };

            const nonExistentId = 'id-inexistente';

            await expect(permissionsService.update(nonExistentId, updatePermissionDTO, SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.update(nonExistentId, updatePermissionDTO, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Permissão não encontrada em nossa base de dados.',
            });
        });

        it('deve retornar a própria permissão sem chamar o método update do repositório quando os dados não forem diferentes.', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });
            const updatePermissionDTO: UpdatePermissionDTO = {
                code: 'permissions:create',
                description: 'Criar permissões',
            };

            const spyUpdate = vi.spyOn(permissionsRepository, 'update');
            const updatedPermission = await permissionsService.update(createdPermission.id, updatePermissionDTO, SUPER_ADMIN_ID);

            expect(updatedPermission).toMatchObject({
                id: createdPermission.id,
                code: createdPermission.code,
                description: createdPermission.description,
            });
            expect(spyUpdate).not.toHaveBeenCalled();
        });

        it('deve lançar AppError 409 quando o novo code já pertence a outra permissão.', async () => {
            await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const toBeChangedPermission = await permissionsRepository.create({
                code: 'permissions:update',
                description: 'Atualizar permissões',
            });

            await expect(permissionsService.update(toBeChangedPermission.id, { code: 'permissions:create' }, SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.update(toBeChangedPermission.id, { code: 'permissions:create' }, SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 409,
                message: 'Já existe outra permissão vinculada a esse code.',
            });
        });

        it('atualiza as propriedades da permissão e mantém o code inalterado quando esse não é alterado.', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const updatedPermission = await permissionsService.update(createdPermission.id, { description: 'Criador de permissões' }, SUPER_ADMIN_ID);

            expect(updatedPermission).toBeTypeOf('object');
            expect(updatedPermission).not.toBeNull();
            expect(updatedPermission?.code).toBe(createdPermission.code);
            expect(updatedPermission?.description).toBe('Criador de permissões');
        });

        it('atualiza a permissão quando todos os dados mudarem.', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const updatedPermission = await permissionsService.update(createdPermission.id, { code: 'permissions:update', description: 'Atualiza permissão' }, SUPER_ADMIN_ID);

            expect(updatedPermission).toBeTypeOf('object');
            expect(updatedPermission).not.toBeNull();
            expect(updatedPermission).toHaveProperty('code');
            expect(updatedPermission.code).toBe('permissions:update');
            expect(updatedPermission).toHaveProperty('description');
            expect(updatedPermission.description).toBe('Atualiza permissão');
        });

        it('não deve invalidar todos os usuários que possuem a permissão atualizada no cache quando o code não muda', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const spyInvalidate = vi.spyOn(mockUserPermissionsProvider, 'invalidatePermissionsByPermission');
            await permissionsService.update(createdPermission.id, { description: 'Atualiza permissão' }, SUPER_ADMIN_ID);

            expect(spyInvalidate).not.toHaveBeenCalled();
        });

        it('deve invalidar todos os usuários que possuem a permissão atualizada no cache quando o code muda', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const spyInvalidate = vi.spyOn(mockUserPermissionsProvider, 'invalidatePermissionsByPermission');
            await permissionsService.update(createdPermission.id, { code: 'permissions:update' }, SUPER_ADMIN_ID);

            expect(spyInvalidate).toHaveBeenCalledWith(createdPermission.id);
        });

        it('AUDITORIA TRANSACIONAL: deve propagar erro e não invalidar cache caso auditLogger.record falhe ao alterar o code da permissão', async () => {
            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit DB failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new PermissionsService(permissionsRepository, mockUserPermissionsProvider, failingAuditLogger);

            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            await expect(serviceWithFailingAudit.update(createdPermission.id, { code: 'permissions:renamed' }, SUPER_ADMIN_ID)).rejects.toThrow('Audit DB failure');
            expect(mockUserPermissionsProvider.invalidatePermissionsByPermission).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #delete', () => {
        it('deve lançar AppError 404 quando tenta deletar um id que não existe', async () => {
            await expect(permissionsService.delete('id-inexistente', SUPER_ADMIN_ID)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.delete('id-inexistente', SUPER_ADMIN_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Permissão não encontrada em nossa base de dados.',
            });
        });

        it('não deve conseguir retornar informações do registro quando for deletado', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const spyDelete = vi.spyOn(permissionsRepository, 'delete');
            await permissionsService.delete(createdPermission.id, SUPER_ADMIN_ID);

            expect(spyDelete).toHaveBeenCalled();
            await expect(permissionsService.show(createdPermission.id)).rejects.toBeInstanceOf(AppError);
            await expect(permissionsService.show(createdPermission.id)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Permissão não encontrada em nossa base de dados.',
            });
        });

        it('deve capturar e invalidar o cache de todos os usuários que possuem a permissão deletada', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:create',
                description: 'Criar permissões',
            });

            const spyDelete = vi.spyOn(permissionsRepository, 'delete');
            await permissionsService.delete(createdPermission.id, SUPER_ADMIN_ID);

            expect(mockUserPermissionsProvider.getAffectedUserIdsByPermission).toHaveBeenCalledWith(createdPermission.id);
            expect(mockUserPermissionsProvider.invalidatePermissionsForUsers).toHaveBeenCalled();
            expect(spyDelete).toHaveBeenCalled();
        });

        it('deve capturar os usuários afetados ANTES de apagar o registro (o cascade apaga o vínculo junto) e só invalidar o cache DEPOIS', async () => {
            const createdPermission = await permissionsRepository.create({
                code: 'permissions:delete-order-test',
                description: 'Permissão para teste de ordem',
            });

            const callOrder: string[] = [];
            mockUserPermissionsProvider.getAffectedUserIdsByPermission = vi.fn().mockImplementation(async () => {
                callOrder.push('getAffectedUserIds');
                return [];
            });
            mockUserPermissionsProvider.invalidatePermissionsForUsers = vi.fn().mockImplementation(async () => {
                callOrder.push('invalidate');
            });
            vi.spyOn(permissionsRepository, 'delete').mockImplementation(async () => {
                callOrder.push('delete');
            });

            await permissionsService.delete(createdPermission.id, SUPER_ADMIN_ID);

            expect(callOrder).toEqual(['getAffectedUserIds', 'delete', 'invalidate']);
        });
    });

    describe('[security]: restrição exclusiva a Super Admins nas mutações do catálogo', () => {
        it('deve lançar AppError 403 em create, update e delete quando o ator autenticado não for Super Admin (*)', async () => {
            const existing = await permissionsRepository.create({
                code: 'departments:show',
                description: 'Visualizar departamentos',
            });

            vi.mocked(mockUserPermissionsProvider.getPermissions).mockResolvedValue(['permissions:create', 'permissions:update', 'permissions:delete', 'departments:show']);

            await expect(permissionsService.create({ code: 'custom:action', description: 'Permissão customizada' }, 'delegated-user')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem gerenciar o catálogo de permissões.',
            });

            await expect(permissionsService.update(existing.id, { code: 'users:delete' }, 'delegated-user')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem gerenciar o catálogo de permissões.',
            });

            await expect(permissionsService.delete(existing.id, 'delegated-user')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Apenas Super Admins podem gerenciar o catálogo de permissões.',
            });
        });

        it('deve permitir create, update e delete quando o ator autenticado possuir curinga de Super Admin (*)', async () => {
            vi.mocked(mockUserPermissionsProvider.getPermissions).mockResolvedValue(['*']);

            const created = await permissionsService.create({ code: 'reports:export', description: 'Exportar relatórios' }, SUPER_ADMIN_ID);
            const updated = await permissionsService.update(created.id, { description: 'Exportar relatórios gerenciais' }, SUPER_ADMIN_ID);
            expect(updated.description).toBe('Exportar relatórios gerenciais');

            await expect(permissionsService.delete(created.id, SUPER_ADMIN_ID)).resolves.toBeUndefined();
        });
    });
});
