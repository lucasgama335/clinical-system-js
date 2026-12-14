import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { departmentsCreateSchema, departmentsListQuerySchema, departmentsUpdateSchema } from '../schemas/departments.schemas';

describe('[UNIT TEST]: Módulo de Departamentos - Schemas', () => {
    describe('[schema]: departmentsCreateSchema', () => {
        describe('[property]: name', () => {
            it('deve retornar erro se o campo nome não estiver presente', () => {
                const payload = {
                    description: 'testando descrição',
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);

                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome do departamento é obrigatório.');
                }
            });

            it('deve retornar erro se o campo nome tiver menos de 2 caracteres', () => {
                const payload = {
                    name: 'a',
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome do departamento deve ter no mínimo 2 caracteres.');
                }
            });

            it('deve retornar erro se o campo nome tiver mais de 100 caracteres', () => {
                const payload = {
                    name: 'a'.repeat(101),
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome do departamento deve ter no máximo 100 caracteres.');
                }
            });

            it('deve conseguir ser validado informado apenas o nome do departamento', () => {
                const payload = {
                    name: 'teste de departamento',
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(true);
            });
        });

        describe('[property]: description', () => {
            it('deve retornar erro se o campo description tiver mais de 500 caracteres', () => {
                const payload = {
                    name: 'teste de departamento',
                    description: 'a'.repeat(501),
                };

                const result2 = departmentsCreateSchema.safeParse(payload);

                expect(result2.success).toBe(false);
                if (!result2.success) {
                    expect(result2.error.issues[0].message).toBe('A descrição deve ter no máximo 500 caracteres.');
                }
            });
        });

        describe('[property]: permissions', () => {
            it('deve retornar erro se o permissions não for um array de string', () => {
                const payload = {
                    name: 'teste de departamento',
                    permissions: 'teste-asf',
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
            });

            it('deve retornar erro se o permissions não for um array com uuid válido', () => {
                const payload = {
                    name: 'teste de departamento',
                    permissions: ['1223'],
                };

                const result = departmentsCreateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Cada ID de permissão deve ser um UUID válido.');
                }
            });

            it('SEGURANÇA: deve aceitar até 100 UUIDs e rejeitar 101 UUIDs em permissions', () => {
                const maxValid = Array.from({ length: 100 }, () => crypto.randomUUID());
                const exceeded = Array.from({ length: 101 }, () => crypto.randomUUID());

                expect(departmentsCreateSchema.safeParse({ name: 'Departamento Válido', permissions: maxValid }).success).toBe(true);

                const result = departmentsCreateSchema.safeParse({ name: 'Departamento Excedido', permissions: exceeded });
                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Máximo de 100 permissões permitidas.');
                }
            });
        });
    });

    describe('[schema]: departmentsUpdateSchema', () => {
        it('deve rejeitar objeto vazio ({}) exigindo ao menos um campo atualizável', () => {
            const result = departmentsUpdateSchema.safeParse({});

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe('Nenhum campo foi enviado para atualização.');
            }
        });

        describe('[property]: name', () => {
            it('deve retornar erro se o campo nome tiver menos de 2 caracteres', () => {
                const payload = {
                    name: 'a',
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome do departamento deve ter no mínimo 2 caracteres.');
                }
            });

            it('deve retornar erro se o campo nome tiver mais de 100 caracteres', () => {
                const payload = {
                    name: 'a'.repeat(101),
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome do departamento deve ter no máximo 100 caracteres.');
                }
            });

            it('deve conseguir ser validado informado apenas o nome do departamento', () => {
                const payload = {
                    name: 'teste de departamento',
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(true);
            });
        });

        describe('[property]: description', () => {
            it('deve retornar erro se o description tiver mais de 500 caracteres', () => {
                const payload = {
                    description: 'a'.repeat(501),
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('A descrição deve ter no máximo 500 caracteres.');
                }
            });
        });

        describe('[property]: permissions', () => {
            it('deve retornar erro se o permissions não for um array de string', () => {
                const payload = {
                    name: 'teste de departamento',
                    permissions: 'teste-asf',
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
            });

            it('deve retornar erro se o permissions não for um array com uuid válido', () => {
                const payload = {
                    name: 'teste de departamento',
                    permissions: ['1223'],
                };

                const result = departmentsUpdateSchema.safeParse(payload);

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Cada ID de permissão deve ser um UUID válido.');
                }
            });

            it('SEGURANÇA: deve rejeitar mais de 100 UUIDs em permissions no update', () => {
                const exceeded = Array.from({ length: 101 }, () => crypto.randomUUID());

                const result = departmentsUpdateSchema.safeParse({ permissions: exceeded });

                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('Máximo de 100 permissões permitidas.');
                }
            });
        });
    });

    describe('[schema]: departmentsListQuerySchema', () => {
        it('deve rejeitar filtro name acima de 100 caracteres e page acima de 200', () => {
            expect(departmentsListQuerySchema.safeParse({ name: 'a'.repeat(100), page: 200 }).success).toBe(true);
            expect(departmentsListQuerySchema.safeParse({ name: 'a'.repeat(101) }).success).toBe(false);
            expect(departmentsListQuerySchema.safeParse({ page: 201 }).success).toBe(false);
        });
    });
});
