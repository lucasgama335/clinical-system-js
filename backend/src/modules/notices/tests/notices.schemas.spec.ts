import { describe, expect, it } from 'vitest';
import { createNoticeSchema, noticesListQuerySchema, updateNoticeSchema } from '../notices.schemas';

const DEPARTMENT_ID = '11111111-1111-4111-8111-111111111111';

describe('[UNIT TEST]: Módulo de Avisos - Schemas Zod', () => {
    it('normaliza título/mensagem e aceita aviso padrão para todos', () => {
        const parsed = createNoticeSchema.parse({
            title: '  Aviso importante  ',
            message: '  Conteúdo do aviso  ',
        });

        expect(parsed.title).toBe('Aviso importante');
        expect(parsed.message).toBe('Conteúdo do aviso');
        expect(parsed.audienceType).toBe('all');
        expect(parsed.isBlocking).toBe(false);
        expect(parsed.isActive).toBe(true);
        expect(parsed.expiresAt).toBeUndefined();
    });

    it('rejeita título/mensagem vazios e expiração em formato inválido', () => {
        expect(() => createNoticeSchema.parse({ title: 'A', message: 'Mensagem' })).toThrow();
        expect(() => createNoticeSchema.parse({ title: 'Título', message: '   ' })).toThrow();
        expect(() =>
            createNoticeSchema.parse({
                title: 'Título',
                message: 'Mensagem',
                expiresAt: '31/12/2026 10:00',
            }),
        ).toThrow();
    });

    it('exige destinos conforme o público informado', () => {
        expect(() =>
            createNoticeSchema.parse({
                title: 'Título',
                message: 'Mensagem',
                audienceType: 'departments',
            }),
        ).toThrow('Selecione ao menos um departamento.');
        expect(() =>
            createNoticeSchema.parse({
                title: 'Título',
                message: 'Mensagem',
                audienceType: 'users',
                userIds: [],
            }),
        ).toThrow('Selecione ao menos um usuário.');
        expect(() =>
            createNoticeSchema.parse({
                title: 'Título',
                message: 'Mensagem',
                audienceType: 'departments',
                departmentIds: ['nao-uuid'],
            }),
        ).toThrow();
    });

    it('aceita públicos válidos e converte expiração ISO para Date', () => {
        const parsed = createNoticeSchema.parse({
            title: 'Título',
            message: 'Mensagem',
            audienceType: 'departments',
            departmentIds: [DEPARTMENT_ID],
            isBlocking: true,
            expiresAt: '2026-12-31T23:59:00.000Z',
        });

        expect(parsed.departmentIds).toEqual([DEPARTMENT_ID]);
        expect(parsed.isBlocking).toBe(true);
        expect(parsed.expiresAt).toBeInstanceOf(Date);
    });

    it('exige ao menos um campo no PATCH e valida público parcial', () => {
        expect(() => updateNoticeSchema.parse({})).toThrow('Nenhum campo foi enviado para atualização.');
        expect(() => updateNoticeSchema.parse({ audienceType: 'users', userIds: [] })).toThrow('Selecione ao menos um usuário.');
        expect(updateNoticeSchema.parse({ isActive: false }).isActive).toBe(false);
        expect(updateNoticeSchema.parse({ audienceType: 'users' }).audienceType).toBe('users');
    });

    it('converte filtros booleanos da query string', () => {
        const parsed = noticesListQuerySchema.parse({
            page: '2',
            limit: '10',
            isActive: 'false',
            isBlocking: 'true',
            search: '  manutenção ',
        });

        expect(parsed.page).toBe(2);
        expect(parsed.isActive).toBe(false);
        expect(parsed.isBlocking).toBe(true);
        expect(parsed.search).toBe('manutenção');
        expect(() => noticesListQuerySchema.parse({ isActive: 'talvez' })).toThrow();
    });
});
