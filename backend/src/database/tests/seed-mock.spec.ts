import { isValidCpf } from '@/common/utils/cpf';
import { DatabaseType } from '@/database';
import { departments, patients, userDepartments, users } from '@/database/schema';
import { describe, expect, it } from 'vitest';
import { MOCK_DEFAULT_PASSWORD, MOCK_PATIENTS, MOCK_USERS, runMockSeed } from '../seed-mock.service';
import { REQUIRED_DEPARTMENTS } from '../seed.service';

describe('[UNIT TEST]: Banco de Dados - Seed Mock', () => {
    it('deve definir 20 usuários únicos com senha padrão testemock@123 e departamentos válidos', () => {
        expect(MOCK_DEFAULT_PASSWORD).toBe('testemock@123');
        expect(MOCK_USERS).toHaveLength(20);
        expect(new Set(MOCK_USERS.map((u) => u.email)).size).toBe(20);

        const validDepartments = new Set(REQUIRED_DEPARTMENTS.map((d) => d.name));
        for (const user of MOCK_USERS) {
            expect(user.departments.length).toBeGreaterThanOrEqual(1);
            for (const deptName of user.departments) {
                expect(validDepartments.has(deptName)).toBe(true);
            }
        }
    });

    it('deve definir 30 pacientes distintos com CPFs válidos e mistura de particular/convênio', () => {
        expect(MOCK_PATIENTS).toHaveLength(30);
        expect(new Set(MOCK_PATIENTS.map((p) => p.cpf)).size).toBe(30);
        expect(new Set(MOCK_PATIENTS.map((p) => p.email)).size).toBe(30);

        for (const patient of MOCK_PATIENTS) {
            expect(isValidCpf(patient.cpf)).toBe(true);
        }

        const particularCount = MOCK_PATIENTS.filter((p) => p.coverageType === 'particular').length;
        const convenioCount = MOCK_PATIENTS.filter((p) => p.coverageType === 'convenio').length;
        expect(particularCount).toBeGreaterThan(0);
        expect(convenioCount).toBeGreaterThan(0);
    });

    it('runMockSeed deve inserir usuários, vínculos de departamento e pacientes filtrando CPFs já existentes (idempotência)', async () => {
        const existingPatientCpf = MOCK_PATIENTS[0].cpf;
        const insertedTables: string[] = [];
        let insertedPatientsPayload: unknown[] = [];

        const fakeDb = {
            insert(table: unknown) {
                return {
                    values(rows: unknown[]) {
                        if (table === users) {
                            insertedTables.push('users');
                            return {
                                onConflictDoNothing() {
                                    return {
                                        returning: async () => rows.map((_, idx) => ({ id: `user-${idx}` })),
                                    };
                                },
                            };
                        }
                        if (table === userDepartments) {
                            insertedTables.push('userDepartments');
                            return {
                                onConflictDoNothing() {
                                    return {
                                        returning: async () => rows.map((_, idx) => ({ id: `ud-${idx}` })),
                                    };
                                },
                            };
                        }
                        if (table === patients) {
                            insertedTables.push('patients');
                            insertedPatientsPayload = rows;
                            return {
                                returning: async () => rows.map((_, idx) => ({ id: `pat-${idx}` })),
                            };
                        }
                        throw new Error('Tabela inesperada no insert');
                    },
                };
            },
            select() {
                return {
                    from(table: unknown) {
                        return {
                            where: async () => {
                                if (table === users) {
                                    return MOCK_USERS.map((u, idx) => ({ id: `user-${idx}`, email: u.email }));
                                }
                                if (table === departments) {
                                    return REQUIRED_DEPARTMENTS.map((d, idx) => ({ id: `dept-${idx}`, name: d.name }));
                                }
                                if (table === patients) {
                                    return [{ cpf: existingPatientCpf }];
                                }
                                return [];
                            },
                        };
                    },
                };
            },
        };

        const result = await runMockSeed(fakeDb as unknown as DatabaseType, { createdById: 'admin-1' });

        expect(insertedTables).toEqual(['users', 'userDepartments', 'patients']);
        expect(result.usersTotal).toBe(20);
        expect(result.usersInserted).toBe(20);
        expect(result.departmentLinksInserted).toBeGreaterThanOrEqual(20);
        expect(result.patientsTotal).toBe(30);
        expect(result.patientsInserted).toBe(29);
        expect(insertedPatientsPayload).toHaveLength(29);
        expect(result.defaultPassword).toBe('testemock@123');
    });
});
