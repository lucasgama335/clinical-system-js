import { describe, expect, it } from 'vitest';
import {
    permissionsCatalogQuerySchema,
    permissionsCreateSchema,
    permissionsListQuerySchema,
    permissionsUpdateSchema,
} from '../schemas/permissions.schemas';

describe('[UNIT TEST]: Módulo de Permissões - Schemas', () => {
    describe('permissionsCreateSchema', () => {
        describe('[property]: code', () => {
            it('o campo code é obrigatório deve retornar um erro de validão quando não for passado', () => {
                const payload = {
                    description: 'olaafsa',
                };

                const result = permissionsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O código é obrigatório');
                }
            });

            it('deve transformar o code para minúsculas', () => {
                const payload = {
                    code: 'USERS:CREATE',
                    description: 'Criar usuários',
                };

                const result = permissionsCreateSchema.safeParse(payload);

                expect(result.success).toBe(true);

                if (result.success) {
                    expect(result.data.code).toBe('users:create');
                }
            });

            it('deve rejeitar o code se não seguir o padrão recurso:acao', () => {
                const payload = {
                    code: 'users',
                    description: 'Criar usuários',
                };

                const result = permissionsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Formato inválido. O código deve seguir o padrão recurso:ação (ex: users:create)');
                }
            });
        });

        describe('[property]: description', () => {
            it('deve rejeitar um description com menos de 5 caracteres', () => {
                const payload = {
                    code: 'users:create',
                    description: 'ola',
                };

                const result = permissionsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O campo description deve ao menos ter 5 caracteres');
                }
            });

            it('o campo description é obrigatório deve retornar um erro de validão quando não for passado', () => {
                const payload = {
                    code: 'users:create',
                };

                const result = permissionsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O campo description é obrigatório.');
                }
            });
        });
    });

    describe('permissionsUpdateSchema', () => {
        it('todos as propriedades são opcionais, logo um objeto vazio é válido', () => {
            const result = permissionsUpdateSchema.safeParse({});
            expect(result.success).toBe(true);
        });

        describe('[property]: code', () => {
            it('deve rejeitar o code se não seguir o padrão recurso:acao', () => {
                const payload = {
                    code: 'users',
                    description: 'Criar usuários',
                };

                const result = permissionsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Formato inválido. O código deve seguir o padrão recurso:ação (ex: users:create)');
                }
            });
        });
    });

    describe('permissionsListQuerySchema', () => {
        it('deve aceitar filtro code até 150 caracteres e rejeitar acima de 150 caracteres (anti-DoS trigrama)', () => {
            expect(permissionsListQuerySchema.safeParse({ code: 'a'.repeat(150) }).success).toBe(true);
            expect(permissionsListQuerySchema.safeParse({ code: 'a'.repeat(151) }).success).toBe(false);
        });
    });

    describe('permissionsCatalogQuerySchema', () => {
        it('aplica paginação padrão de 25 itens e aceita busca e recurso normalizados', () => {
            expect(permissionsCatalogQuerySchema.parse({})).toEqual({ page: 1, limit: 25 });

            const parsed = permissionsCatalogQuerySchema.parse({
                page: '2',
                limit: '50',
                search: '  financeiro  ',
                resource: '  Financial  ',
            });
            expect(parsed).toEqual({
                page: 2,
                limit: 50,
                search: 'financeiro',
                resource: 'financial',
            });
        });

        it('aceita recursos com letras minúsculas, números e hífen', () => {
            expect(
                permissionsCatalogQuerySchema.safeParse({ resource: 'clinic-2' }).success,
            ).toBe(true);
        });

        it.each([
            { page: 0 },
            { page: 1.5 },
            { limit: 0 },
            { limit: 101 },
            { search: 'a'.repeat(151) },
            { resource: 'Users!' },
            { resource: 'users_extra' },
            { resource: 'users extra' },
        ])('rejeita parâmetro inválido (%o)', (input) => {
            expect(permissionsCatalogQuerySchema.safeParse(input).success).toBe(false);
        });
    });
});
