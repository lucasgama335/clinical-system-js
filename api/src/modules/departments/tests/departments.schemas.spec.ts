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

            it('deve retornar erro se o campo nome tiver menos de 2 caracteres após sanitização', () => {
                expect(departmentsCreateSchema.safeParse({ name: 'a' }).success).toBe(false);
                expect(departmentsCreateSchema.safeParse({ name: '   a   ' }).success).toBe(false);

                const result = departmentsCreateSchema.safeParse({ name: 'a' });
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

            it('deve sanitizar o nome capitalizando cada palavra e normalizando espaços', () => {
                const result = departmentsCreateSchema.safeParse({
                    name: '  clínica   médica   geral  ',
                });

                expect(result.success).toBe(true);
                if (result.success) {
                    expect(result.data.name).toBe('Clínica Médica Geral');
                }
            });
        });

        describe('[property]: description', () => {
            it('deve sanitizar a descrição capitalizando cada palavra e normalizando espaços', () => {
                const result = departmentsCreateSchema.safeParse({
                    name: 'recepção',
                    description: '  atendimento   ao paciente e   agendamento  ',
                });

                expect(result.success).toBe(true);
                if (result.success) {
                    expect(result.data.name).toBe('Recepção');
                    expect(result.data.description).toBe('Atendimento Ao Paciente E Agendamento');
                }
            });

            it('deve retornar erro se o campo description tiver mais de 500 caracteres', () => {
                const payload = {
                    name: 'teste de departamento',
                    description: 'a'.repeat(501),
                };

                const result = departmentsCreateSchema.safeParse(payload);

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

        it('deve sanitizar name e description na atualização', () => {
            const result = departmentsUpdateSchema.safeParse({
                name: '  enfermagem   clínica ',
                description: '  suporte   assistencial  ',
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.name).toBe('Enfermagem Clínica');
                expect(result.data.description).toBe('Suporte Assistencial');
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