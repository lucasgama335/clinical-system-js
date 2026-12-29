import { describe, expect, it } from 'vitest';
import type { ApiNotice, ApiUserNotice } from '../../types';
import {
    describeNoticeAudience,
    fromDateTimeLocalValue,
    getNoticeStatus,
    splitUserNotices,
    toDateTimeLocalValue,
} from '../notices';

const baseNotice: ApiNotice = {
    id: 'n1',
    title: 'Aviso',
    message: 'Mensagem',
    audienceType: 'all',
    isBlocking: false,
    isActive: true,
    expiresAt: null,
    createdById: 'u1',
    updatedById: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
    audience: { departments: [], users: [] },
    viewsCount: 0,
};

const userNotice = (overrides: Partial<ApiUserNotice>): ApiUserNotice => ({
    id: 'n1',
    title: 'Aviso',
    message: 'Mensagem',
    isBlocking: false,
    expiresAt: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    viewedAt: null,
    ...overrides,
});

describe('[UNIT TEST]: utilitários de avisos', () => {
    it('calcula o status do aviso considerando ativação e expiração', () => {
        const now = new Date('2026-12-29T12:00:00.000Z');
        expect(getNoticeStatus(baseNotice, now)).toBe('active');
        expect(getNoticeStatus({ ...baseNotice, isActive: false }, now)).toBe('inactive');
        expect(getNoticeStatus({ ...baseNotice, expiresAt: '2026-12-29T11:59:59.000Z' }, now)).toBe(
            'expired',
        );
        expect(getNoticeStatus({ ...baseNotice, expiresAt: '2026-12-29T12:00:00.000Z' }, now)).toBe(
            'expired',
        );
    });

    it('descreve o público de forma resumida', () => {
        expect(describeNoticeAudience(baseNotice)).toBe('Todos os usuários');
        expect(
            describeNoticeAudience({
                ...baseNotice,
                audienceType: 'departments',
                audience: {
                    departments: [
                        { id: 'd1', name: 'Recepção' },
                        { id: 'd2', name: 'Financeiro' },
                        { id: 'd3', name: 'Laboratório' },
                    ],
                    users: [],
                },
            }),
        ).toBe('Recepção, Financeiro +1');
        expect(
            describeNoticeAudience({
                ...baseNotice,
                audienceType: 'users',
                audience: {
                    departments: [],
                    users: [{ id: 'u1', name: 'Maria Oliveira', email: 'maria@teste.local' }],
                },
            }),
        ).toBe('Maria Oliveira');
        expect(
            describeNoticeAudience({
                ...baseNotice,
                audienceType: 'users',
                audience: { departments: [], users: [] },
            }),
        ).toBe('Nenhum usuário selecionado');
    });

    it('separa pendências bloqueantes, não lidos e visualizados', () => {
        const result = splitUserNotices([
            userNotice({ id: 'viewed', viewedAt: '2026-12-29T12:05:00.000Z' }),
            userNotice({
                id: 'blocking-new',
                isBlocking: true,
                createdAt: '2026-12-29T12:02:00.000Z',
            }),
            userNotice({ id: 'unread', createdAt: '2026-12-29T12:03:00.000Z' }),
            userNotice({
                id: 'blocking-viewed',
                isBlocking: true,
                viewedAt: '2026-12-29T12:04:00.000Z',
            }),
            userNotice({
                id: 'blocking-old',
                isBlocking: true,
                createdAt: '2026-12-29T12:01:00.000Z',
            }),
        ]);

        expect(result.pendingBlocking.map((notice) => notice.id)).toEqual([
            'blocking-old',
            'blocking-new',
        ]);
        expect(result.unread.map((notice) => notice.id)).toEqual(['unread']);
        expect(result.viewed.map((notice) => notice.id)).toEqual(['viewed', 'blocking-viewed']);
    });

    it('converte datas entre ISO e o valor de datetime-local', () => {
        const localValue = toDateTimeLocalValue('2026-12-30T18:30:00.000Z');
        expect(localValue).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
        expect(fromDateTimeLocalValue(localValue)).toBe('2026-12-30T18:30:00.000Z');
        expect(fromDateTimeLocalValue('')).toBeNull();
        expect(toDateTimeLocalValue(null)).toBe('');
    });
});
