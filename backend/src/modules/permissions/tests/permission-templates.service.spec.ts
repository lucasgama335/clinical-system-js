import { AppError } from '@/common/exceptions/AppError';
import { describe, expect, it, vi } from 'vitest';
import type { IPermissionTemplatesRepository } from '../repositories/permission-templates.repository';
import { PermissionTemplatesService } from '../permission-templates.service';
import type { PermissionTemplate } from '../types/permission-templates.types';
import type { Permission } from '../types/permissions.types';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const TEMPLATE_ID = '22222222-2222-4222-8222-222222222222';
const PERM_A = '33333333-3333-4333-8333-333333333331';
const PERM_B = '33333333-3333-4333-8333-333333333332';

const permA: Permission = {
    id: PERM_A,
    code: 'users:show',
    description: 'Ver usuários',
    createdAt: new Date('2026-12-28T00:00:00.000Z'),
    updatedAt: new Date('2026-12-28T00:00:00.000Z'),
};
const permB: Permission = {
    ...permA,
    id: PERM_B,
    code: 'patients:show',
    description: 'Ver pacientes',
};

function makeTemplate(overrides: Partial<PermissionTemplate> = {}): PermissionTemplate {
    return {
        id: TEMPLATE_ID,
        name: 'Recepção',
        description: 'Modelo da recepção',
        createdById: ACTOR_ID,
        updatedById: null,
        createdAt: new Date('2026-12-28T00:00:00.000Z'),
        updatedAt: new Date('2026-12-28T00:00:00.000Z'),
        ...overrides,
    };
}

function makeService(options: { actorPermissions?: string[]; existing?: (PermissionTemplate & { permissions: Permission[] }) | null } = {}) {
    const template = makeTemplate();
    const stored = options.existing === undefined ? { ...template, permissions: [permA] } : options.existing;

    const findMany = vi.fn(async () => ({
        templates: [{ ...template, permissionCount: 1 }],
        total: 1,
    }));
    const findById = vi.fn(async (id: string) => (stored && id === TEMPLATE_ID ? makeTemplate() : null));
    const findByIdWithPermissions = vi.fn(async (id: string) => (stored && id === TEMPLATE_ID ? stored : null));
    const findByName = vi.fn(async (_name: string) => null as PermissionTemplate | null);
    const checkPermissionsExist = vi.fn(async () => true);
    const getPermissionCodesByIds = vi.fn(async (ids: string[]) =>
        ids.map((id) => (id === PERM_A ? permA.code : permB.code)),
    );
    const create = vi.fn(async (data: { name: string; description: string | null; permissionIds: string[] }) => ({
        ...makeTemplate({ name: data.name, description: data.description }),
        id: 'new-template-id',
        permissions: [permA],
    }));
    const update = vi.fn(async (id: string, data: { name?: string; description?: string | null; permissionIds?: string[] }) => ({
        ...makeTemplate(),
        id,
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        permissions: data.permissionIds ? [permA] : stored?.permissions ?? [],
    }));
    const remove = vi.fn(async () => undefined);
    const transaction = vi.fn(async <T>(fn: (tx: unknown) => Promise<T>) => fn({}));

    const repo = {
        findMany,
        findById,
        findByIdWithPermissions,
        findByName,
        checkPermissionsExist,
        getPermissionCodesByIds,
        create,
        update,
        delete: remove,
        transaction,
    } as unknown as IPermissionTemplatesRepository;

    const record = vi.fn(async () => undefined);
    const auditLogger = { record, recordBestEffort: vi.fn(async () => undefined) };
    const userPermissionsProvider = {
        getPermissions: vi.fn(async () => options.actorPermissions ?? ['*']),
    };

    const service = new PermissionTemplatesService(
        repo,
        userPermissionsProvider as never,
        auditLogger as never,
    );
    return {
        service,
        findMany,
        findById,
        findByIdWithPermissions,
        findByName,
        checkPermissionsExist,
        getPermissionCodesByIds,
        create,
        update,
        remove,
        record,
    };
}

describe('[UNIT TEST]: Serviço de modelos de permissões', () => {
    it('lista modelos com paginação', async () => {
        const { service } = makeService();
        const result = await service.list(2, 10, { search: 'Recepção' });
        expect(result.templates).toHaveLength(1);
        expect(result.meta).toEqual({ page: 2, limit: 10, total: 1, totalPages: 1 });
    });

    it('retorna 404 ao exibir modelo inexistente', async () => {
        const { service } = makeService({ existing: null });
        await expect(service.show(TEMPLATE_ID)).rejects.toMatchObject({ statusCode: 404 });
    });

    it('cria modelo deduplicando permissões e registrando auditoria', async () => {
        const { service, create, record } = makeService();
        const created = await service.create(
            { name: '  Recepção  ', description: '  Atendimento  ', permissionIds: [PERM_A, PERM_A, PERM_B] },
            ACTOR_ID,
        );

        expect(created.name).toBe('Recepção');
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Recepção',
                description: 'Atendimento',
                permissionIds: [PERM_A, PERM_B],
                createdById: ACTOR_ID,
            }),
            expect.anything(),
        );
        expect(record).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'permission_template.created',
                entityId: 'new-template-id',
            }),
            expect.anything(),
        );
    });

    it('rejeita nome duplicado com 409 e permissões inexistentes com 400', async () => {
        const duplicated = makeService();
        duplicated.findByName.mockResolvedValue(makeTemplate());
        await expect(
            duplicated.service.create({ name: 'Recepção', permissionIds: [PERM_A] }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 409 });

        const invalidPermission = makeService();
        invalidPermission.checkPermissionsExist.mockResolvedValue(false);
        await expect(
            invalidPermission.service.create({ name: 'Recepção', permissionIds: [PERM_A] }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('impede incluir permissão que o ator não possui, salvo Super Admin', async () => {
        const regular = makeService({ actorPermissions: [permA.code] });
        await expect(
            regular.service.create({ name: 'Recepção', permissionIds: [PERM_A, PERM_B] }, ACTOR_ID),
        ).rejects.toBeInstanceOf(AppError);

        const superAdmin = makeService({ actorPermissions: ['*'] });
        await expect(
            superAdmin.service.create({ name: 'Recepção', permissionIds: [PERM_A, PERM_B] }, ACTOR_ID),
        ).resolves.toBeDefined();
    });

    it('atualiza somente os campos alterados e valida apenas permissões adicionadas', async () => {
        const { service, update, record } = makeService({ actorPermissions: [] });
        const updated = await service.update(TEMPLATE_ID, { name: 'Recepção 2' }, ACTOR_ID);
        expect(updated.name).toBe('Recepção 2');
        expect(update).toHaveBeenCalledWith(
            TEMPLATE_ID,
            expect.objectContaining({ name: 'Recepção 2', updatedById: ACTOR_ID }),
            expect.anything(),
        );
        expect(record).toHaveBeenCalledWith(
            expect.objectContaining({ action: 'permission_template.updated' }),
            expect.anything(),
        );

        const adding = makeService({ actorPermissions: [] });
        await expect(
            adding.service.update(TEMPLATE_ID, { permissionIds: [PERM_A, PERM_B] }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('exclui modelo e registra auditoria', async () => {
        const { service, remove, record } = makeService();
        await service.delete(TEMPLATE_ID, ACTOR_ID);
        expect(remove).toHaveBeenCalledWith(TEMPLATE_ID, expect.anything());
        expect(record).toHaveBeenCalledWith(
            expect.objectContaining({ action: 'permission_template.deleted', entityId: TEMPLATE_ID }),
            expect.anything(),
        );

        const missing = makeService({ existing: null });
        await expect(missing.service.delete(TEMPLATE_ID, ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
    });
});
