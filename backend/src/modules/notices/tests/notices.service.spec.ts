import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NoticesService } from '../notices.service';
import type { CreateNoticeInput, UpdateNoticeInput } from '../types/notices.types';
import { InMemoryNoticesRepository } from './repositories/in-memory-notices.repository';

const ACTOR_ID = 'user-admin';
const USER_ID = 'user-1';

describe('[UNIT TEST]: Módulo de Avisos - Service', () => {
    let repository: InMemoryNoticesRepository;
    let auditLogger: IAuditLogger;
    let service: NoticesService;

    const baseInput = (overrides: Partial<CreateNoticeInput> = {}): CreateNoticeInput => ({
        title: 'Aviso de manutenção',
        message: 'O sistema ficará indisponível das 22h às 23h.',
        audienceType: 'all',
        isBlocking: false,
        isActive: true,
        expiresAt: null,
        ...overrides,
    });

    beforeEach(() => {
        repository = new InMemoryNoticesRepository();
        repository.now = () => new Date('2026-12-29T12:00:00.000Z');
        repository.validDepartmentIds.add('dept-1');
        repository.validDepartmentIds.add('dept-2');
        repository.departmentNames.set('dept-2', 'Financeiro');
        repository.departmentNames.set('dept-1', 'Recepção');
        repository.validUserIds.add(USER_ID);
        repository.validUserIds.add('user-2');
        repository.userSummaries.set(USER_ID, { name: 'Maria Oliveira', email: 'maria@teste.local' });
        repository.userSummaries.set('user-2', { name: 'João Silva', email: 'joao@teste.local' });
        auditLogger = { record: vi.fn(), recordBestEffort: vi.fn() };
        service = new NoticesService(repository, auditLogger, () => new Date('2026-12-29T12:00:00.000Z'));
    });

    describe('[security]: actorId', () => {
        it('rejeita actorId vazio em create, update e delete', async () => {
            const notice = await service.create(baseInput(), ACTOR_ID);

            await expect(service.create(baseInput(), '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(service.update(notice.id, { title: 'Outro título' }, '   ')).rejects.toMatchObject({
                statusCode: 401,
            });
            await expect(service.delete(notice.id, '')).rejects.toMatchObject({ statusCode: 401 });
        });
    });

    describe('[method]: #create', () => {
        it('cria aviso para todos com valores padrão e auditoria', async () => {
            const notice = await service.create(baseInput({ audienceType: 'departments', departmentIds: ['dept-1', 'dept-1'] }), ACTOR_ID);

            expect(notice.audienceType).toBe('departments');
            expect(notice.audience.departments).toEqual([{ id: 'dept-1', name: 'Recepção' }]);
            expect(notice.isBlocking).toBe(false);
            expect(notice.isActive).toBe(true);
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: 'notice.created',
                    entityType: 'notice',
                    entityId: notice.id,
                }),
                expect.anything(),
            );
        });

        it('exige ao menos um destino quando o público é departamento ou usuário', async () => {
            await expect(service.create(baseInput({ audienceType: 'departments', departmentIds: [] }), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Selecione ao menos um departamento.',
            });
            await expect(service.create(baseInput({ audienceType: 'users', userIds: [] }), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Selecione ao menos um usuário.',
            });
        });

        it('valida existência dos destinos informados', async () => {
            await expect(service.create(baseInput({ audienceType: 'departments', departmentIds: ['dept-x'] }), ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
            await expect(service.create(baseInput({ audienceType: 'users', userIds: ['user-x'] }), ACTOR_ID)).rejects.toMatchObject({ statusCode: 400 });
        });

        it('exige data de expiração futura quando informada', async () => {
            await expect(service.create(baseInput({ expiresAt: new Date('2026-12-29T11:59:59.000Z') }), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'A data de expiração deve ser futura.',
            });

            const notice = await service.create(baseInput({ expiresAt: new Date('2026-12-30T12:00:00.000Z') }), ACTOR_ID);
            expect(notice.expiresAt?.toISOString()).toBe('2026-12-30T12:00:00.000Z');
        });
    });

    describe('[method]: #list / #show / #delete', () => {
        it('lista com paginação e busca', async () => {
            await service.create(baseInput({ title: 'Feriado municipal' }), ACTOR_ID);
            await service.create(baseInput({ title: 'Nova senha de acesso' }), ACTOR_ID);

            const result = await service.list(1, 10, { search: 'feriado' });

            expect(result.notices).toHaveLength(1);
            expect(result.notices[0]?.title).toBe('Feriado municipal');
            expect(result.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
        });

        it('retorna 404 em show/update/delete de aviso inexistente', async () => {
            await expect(service.show('inexistente')).rejects.toMatchObject({ statusCode: 404 });
            await expect(service.update('inexistente', { title: 'Novo' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
            });
            await expect(service.delete('inexistente', ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
        });

        it('exclui aviso e registra auditoria', async () => {
            const notice = await service.create(baseInput(), ACTOR_ID);
            await service.delete(notice.id, ACTOR_ID);

            await expect(service.show(notice.id)).rejects.toMatchObject({ statusCode: 404 });
            expect(auditLogger.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'notice.deleted', entityId: notice.id }), expect.anything());
        });
    });

    describe('[method]: #update - reset de visualizações', () => {
        it('mantém visualizações ao alterar apenas status ativo ou expiração', async () => {
            const notice = await service.create(baseInput(), ACTOR_ID);
            await service.markMineViewed(notice.id, USER_ID);

            const updated = await service.update(
                notice.id,
                {
                    isActive: false,
                    expiresAt: new Date('2026-12-31T12:00:00.000Z'),
                },
                ACTOR_ID,
            );

            expect(updated.isActive).toBe(false);
            expect(repository.views.get(notice.id)?.has(USER_ID)).toBe(true);
        });

        it('reseta visualizações ao alterar título, mensagem, bloqueio ou público', async () => {
            const notice = await service.create(baseInput(), ACTOR_ID);

            const changes: UpdateNoticeInput[] = [
                { title: 'Título atualizado' },
                { message: 'Mensagem atualizada' },
                { isBlocking: true },
                { audienceType: 'users', userIds: [USER_ID] },
            ];

            for (const change of changes) {
                await service.markMineViewed(notice.id, USER_ID);
                expect(repository.views.get(notice.id)?.has(USER_ID)).toBe(true);

                await service.update(notice.id, change, ACTOR_ID);

                expect(Boolean(repository.views.get(notice.id)?.has(USER_ID))).toBe(false);
            }
        });
    });

    describe('[method]: #listMine / #markMineViewed', () => {
        it('lista apenas avisos visíveis, ativos e não expirados para o usuário', async () => {
            repository.userDepartmentIds.set(USER_ID, ['dept-1']);

            await service.create(baseInput({ title: 'Todos' }), ACTOR_ID);
            await service.create(baseInput({ title: 'Do meu departamento', audienceType: 'departments', departmentIds: ['dept-1'] }), ACTOR_ID);
            await service.create(baseInput({ title: 'Outro departamento', audienceType: 'departments', departmentIds: ['dept-2'] }), ACTOR_ID);
            await service.create(baseInput({ title: 'Só para mim', audienceType: 'users', userIds: [USER_ID] }), ACTOR_ID);
            await service.create(baseInput({ title: 'Só para outro', audienceType: 'users', userIds: ['user-2'] }), ACTOR_ID);
            await service.create(baseInput({ title: 'Inativo', isActive: false }), ACTOR_ID);
            await service.create(baseInput({ title: 'Expirado', expiresAt: new Date('2026-12-30T12:00:00.000Z') }), ACTOR_ID);

            repository.now = () => new Date('2026-12-31T12:00:00.000Z');

            const notices = await service.listMine(USER_ID);
            const titles = notices.map((item) => item.title);

            expect(titles).toEqual(expect.arrayContaining(['Todos', 'Do meu departamento', 'Só para mim']));
            expect(titles).not.toContain('Só para outro');
            expect(titles).not.toContain('Outro departamento');
            expect(titles).not.toContain('Inativo');
            expect(titles).not.toContain('Expirado');
            expect(titles).toHaveLength(3);
        });

        it('coloca avisos bloqueantes pendentes primeiro, do mais antigo para o mais novo', async () => {
            const first = await service.create(baseInput({ title: 'Bloqueante 1', isBlocking: true }), ACTOR_ID);
            const second = await service.create(baseInput({ title: 'Bloqueante 2', isBlocking: true }), ACTOR_ID);
            await service.create(baseInput({ title: 'Comum', isBlocking: false }), ACTOR_ID);

            const notices = await service.listMine(USER_ID);
            expect(notices.slice(0, 2).map((item) => item.title)).toEqual(['Bloqueante 1', 'Bloqueante 2']);

            await service.markMineViewed(first.id, USER_ID);
            const afterFirstViewed = await service.listMine(USER_ID);
            expect(afterFirstViewed[0]?.title).toBe('Bloqueante 2');

            await service.markMineViewed(second.id, USER_ID);
            const afterAllViewed = await service.listMine(USER_ID);
            expect(afterAllViewed.filter((item) => item.isBlocking && !item.viewedAt)).toHaveLength(0);
            expect(afterAllViewed.map((item) => item.title)).toContain('Bloqueante 2');
        });

        it('marca visualização de forma idempotente e rejeita aviso não visível', async () => {
            const notice = await service.create(baseInput(), ACTOR_ID);
            const otherUserNotice = await service.create(baseInput({ audienceType: 'users', userIds: ['user-2'] }), ACTOR_ID);

            const viewed = await service.markMineViewed(notice.id, USER_ID);
            expect(viewed.viewedAt).toBeInstanceOf(Date);

            const viewedAgain = await service.markMineViewed(notice.id, USER_ID);
            expect(viewedAgain.viewedAt?.getTime()).toBe(viewed.viewedAt?.getTime());

            await expect(service.markMineViewed(otherUserNotice.id, USER_ID)).rejects.toMatchObject({
                statusCode: 404,
            });
        });
    });
});
