import { ARGON2_HASH_OPTIONS } from '@/common/infra/providers/hash.provider';
import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import {
    ISeedStore,
    REQUIRED_DEPARTMENTS,
    REQUIRED_EXPENSE_CATEGORIES,
    REQUIRED_PAYMENT_METHODS,
    REQUIRED_PERMISSION_TEMPLATES,
    REQUIRED_PERMISSIONS,
    RequiredDepartmentDefinition,
    RequiredExpenseCategoryDefinition,
    RequiredPaymentMethodDefinition,
    RequiredPermissionDefinition,
    RequiredPermissionTemplateDefinition,
    runSeed,
} from '../seed.service';

interface StoredDepartment {
    name: string;
    description: string;
    createdById: string | null;
}

interface StoredUser {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    passwordHash: string;
    isSuperUser: boolean;
}

class InMemorySeedStore implements ISeedStore {
    public permissions = new Map<string, RequiredPermissionDefinition>();
    public departments = new Map<string, StoredDepartment>();
    public permissionTemplates = new Map<string, RequiredPermissionTemplateDefinition & { createdById: string | null }>();
    public paymentMethods = new Map<string, RequiredPaymentMethodDefinition & { createdById: string | null }>();
    public expenseCategories = new Map<string, RequiredExpenseCategoryDefinition & { createdById: string | null }>();
    public users = new Map<string, StoredUser>();

    async insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]> {
        const inserted: string[] = [];

        for (const item of items) {
            if (!this.permissions.has(item.code)) {
                this.permissions.set(item.code, item);
                inserted.push(item.code);
            }
        }

        return inserted;
    }

    async insertDepartmentsIdempotent(items: readonly RequiredDepartmentDefinition[], createdById: string | null = null): Promise<string[]> {
        const inserted: string[] = [];

        for (const item of items) {
            // Espelha o índice único funcional `departments_name_lower_uidx` (`lower(name)`)
            const normalizedKey = item.name.toLowerCase();
            if (!this.departments.has(normalizedKey)) {
                this.departments.set(normalizedKey, {
                    name: item.name,
                    description: item.description,
                    createdById: createdById ?? null,
                });
                inserted.push(item.name);
            }
        }

        return inserted;
    }

    async insertPermissionTemplatesIdempotent(items: readonly RequiredPermissionTemplateDefinition[], createdById: string | null = null): Promise<string[]> {
        const inserted: string[] = [];

        for (const item of items) {
            const normalizedKey = item.name.trim().toLowerCase();
            if (this.permissionTemplates.has(normalizedKey)) {
                continue;
            }
            for (const code of item.permissionCodes) {
                if (!this.permissions.has(code)) {
                    throw new Error(`Permissão inexistente no seed: ${code}`);
                }
            }
            this.permissionTemplates.set(normalizedKey, {
                ...item,
                createdById: createdById ?? null,
            });
            inserted.push(item.name);
        }

        return inserted;
    }

    async insertPaymentMethodsIdempotent(items: readonly RequiredPaymentMethodDefinition[], createdById: string | null = null): Promise<string[]> {
        const inserted: string[] = [];

        for (const item of items) {
            const normalizedKey = item.name.trim().toLowerCase();
            if (!this.paymentMethods.has(normalizedKey)) {
                this.paymentMethods.set(normalizedKey, {
                    ...item,
                    createdById: createdById ?? null,
                });
                inserted.push(item.name);
            }
        }

        return inserted;
    }

    async insertExpenseCategoriesIdempotent(items: readonly RequiredExpenseCategoryDefinition[], createdById: string | null = null): Promise<string[]> {
        const inserted: string[] = [];
        for (const item of items) {
            const normalizedKey = item.name.trim().toLowerCase();
            if (!this.expenseCategories.has(normalizedKey)) {
                this.expenseCategories.set(normalizedKey, {
                    ...item,
                    createdById: createdById ?? null,
                });
                inserted.push(item.name);
            }
        }
        return inserted;
    }

    async findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null> {
        const user = this.users.get(email);
        if (!user) {
            return null;
        }

        return { id: user.id, isSuperUser: user.isSuperUser };
    }

    async insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null> {
        if (this.users.has(data.email)) {
            return null;
        }

        const id = crypto.randomUUID();
        this.users.set(data.email, {
            id,
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email,
            passwordHash: data.passwordHash,
            isSuperUser: true,
        });

        return id;
    }
}

describe('[UNIT TEST]: Database Seed Service', () => {
    let store: InMemorySeedStore;
    let mockHashPassword: ReturnType<typeof vi.fn<(plainText: string) => Promise<string>>>;

    beforeEach(() => {
        store = new InMemorySeedStore();
        mockHashPassword = vi.fn(async (plain: string) => `hashed:${plain}`);
    });

    it('deve garantir que REQUIRED_PERMISSIONS não contém códigos duplicados e inclui as permissões de pacientes e prontuário', () => {
        const codes = REQUIRED_PERMISSIONS.map((perm) => perm.code);

        expect(new Set(codes).size).toBe(REQUIRED_PERMISSIONS.length);
        expect(codes).toEqual(
            expect.arrayContaining([
                'patients:show',
                'patients:create',
                'patients:update',
                'patients:delete',
                'medical-records:show',
                'medical-records:update',
                'services:show',
                'services:show-all',
                'services:manage',
                'financial:show',
                'financial:show-all',
                'financial:create',
                'financial:update',
                'financial:delete',
                'financial:discount',
                'financial:settings-manage',
                'financial:payouts-manage',
                'notices:show',
                'notices:manage',
            ]),
        );
    });

    it('deve definir os modelos de permissões iniciais e um modelo por conselho com as permissões de Médico', () => {
        const names = REQUIRED_PERMISSION_TEMPLATES.map((template) => template.name);
        const normalized = names.map((name) => name.toLowerCase());
        expect(new Set(normalized).size).toBe(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(names).toEqual(expect.arrayContaining(['Recepção', 'Médico', 'Dentista', 'CRP - Psicólogo']));
        expect(REQUIRED_PERMISSION_TEMPLATES).toHaveLength(18);

        const permissionCodes = new Set(REQUIRED_PERMISSIONS.map((permission) => permission.code));
        for (const template of REQUIRED_PERMISSION_TEMPLATES) {
            expect(new Set(template.permissionCodes).size).toBe(template.permissionCodes.length);
            for (const code of template.permissionCodes) {
                expect(permissionCodes.has(code)).toBe(true);
            }
        }

        const medical = REQUIRED_PERMISSION_TEMPLATES.find((template) => template.name === 'Médico');
        const dental = REQUIRED_PERMISSION_TEMPLATES.find((template) => template.name === 'Dentista');
        const reception = REQUIRED_PERMISSION_TEMPLATES.find((template) => template.name === 'Recepção');
        expect(medical?.permissionCodes).toHaveLength(24);
        expect(dental?.permissionCodes).toEqual(expect.arrayContaining([...medical!.permissionCodes, 'dental-followups:show', 'dental-followups:manage']));
        expect(reception?.permissionCodes).toHaveLength(24);
        expect(reception?.permissionCodes).toEqual(
            expect.arrayContaining(['appointments:show-all', 'financial:show-all', 'patients:show-all', 'queue:manage', 'medical-records:update']),
        );

        const councilTemplates = REQUIRED_PERMISSION_TEMPLATES.filter((template) => template.name !== 'Recepção' && template.name !== 'Médico' && template.name !== 'Dentista');
        expect(councilTemplates).toHaveLength(15);
        expect(councilTemplates.map((template) => template.name)).toEqual(
            expect.arrayContaining([
                'CRM - Médico',
                'COREN - Enfermeiro',
                'CRO - Dentista',
                'CRP - Psicólogo',
                'CRN - Nutricionista',
                'CREFITO - Fisioterapeuta e Terapeuta Ocupacional',
                'CRF - Farmacêutico',
                'CRFa - Fonoaudiólogo',
                'CRBM - Biomédico',
                'CREF - Profissional de Educação Física',
                'CRESS - Assistente Social',
                'CRBio - Biólogo',
                'CRMV - Médico Veterinário',
                'CRTR - Técnico em Radiologia',
                'CRQ - Químico',
            ]),
        );
        for (const template of councilTemplates) {
            expect([...template.permissionCodes].sort()).toEqual([...medical!.permissionCodes].sort());
        }
    });

    it('deve garantir que REQUIRED_DEPARTMENTS não contém duplicatas case-insensitive e inclui Dermatologia corrigido', () => {
        const normalizedNames = REQUIRED_DEPARTMENTS.map((dept) => dept.name.toLowerCase());
        expect(new Set(normalizedNames).size).toBe(REQUIRED_DEPARTMENTS.length);
        expect(REQUIRED_DEPARTMENTS).toHaveLength(29);
        expect(normalizedNames).toContain('dermatologia');
        expect(normalizedNames).not.toContain('demartologia');
    });

    it('deve popular permissões e departamentos com createdById null quando credenciais de Super Admin não forem informadas', async () => {
        const result = await runSeed({}, { store, hashPassword: mockHashPassword });

        expect(result.permissionsTotal).toBe(REQUIRED_PERMISSIONS.length);
        expect(result.permissionsInserted).toBe(REQUIRED_PERMISSIONS.length);
        expect(result.departmentsTotal).toBe(REQUIRED_DEPARTMENTS.length);
        expect(result.departmentsInserted).toBe(REQUIRED_DEPARTMENTS.length);
        expect(result.insertedDepartmentNames).toHaveLength(REQUIRED_DEPARTMENTS.length);
        expect(result.paymentMethodsTotal).toBe(REQUIRED_PAYMENT_METHODS.length);
        expect(result.paymentMethodsInserted).toBe(REQUIRED_PAYMENT_METHODS.length);
        expect(result.insertedPaymentMethodNames).toEqual(['Dinheiro', 'Pix', 'Cartão de Débito', 'Cartão de Crédito']);
        expect(result.expenseCategoriesTotal).toBe(REQUIRED_EXPENSE_CATEGORIES.length);
        expect(result.expenseCategoriesInserted).toBe(REQUIRED_EXPENSE_CATEGORIES.length);
        expect(result.insertedExpenseCategoryNames).toHaveLength(REQUIRED_EXPENSE_CATEGORIES.length);
        expect(result.insertedExpenseCategoryNames).toContain('Aluguel');
        expect(result.insertedExpenseCategoryNames).toContain('Outros');
        expect(result.permissionTemplatesTotal).toBe(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(result.permissionTemplatesInserted).toBe(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(result.insertedPermissionTemplateNames).toHaveLength(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(store.permissionTemplates.size).toBe(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(result.superAdmin).toEqual({ status: 'skipped_no_credentials' });

        expect(mockHashPassword).not.toHaveBeenCalled();
        expect(store.departments.size).toBe(REQUIRED_DEPARTMENTS.length);

        for (const dept of store.departments.values()) {
            expect(dept.createdById).toBeNull();
        }
    });

    it('deve criar o Super Admin e vincular seu userId como createdById nos departamentos inseridos', async () => {
        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_FIRST_NAME: '  Lucas  ',
                SEED_SUPER_ADMIN_LAST_NAME: '  Gama  ',
                SEED_SUPER_ADMIN_EMAIL: '  Admin@Clinica.com.br  ',
                SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
            },
            { store, hashPassword: mockHashPassword },
        );

        expect(result.superAdmin.status).toBe('created');
        expect(result.superAdmin.userId).toBeTypeOf('string');
        expect(result.departmentsInserted).toBe(REQUIRED_DEPARTMENTS.length);
        expect(mockHashPassword).toHaveBeenCalledTimes(1);

        const createdAdmin = store.users.get('admin@clinica.com.br');
        expect(createdAdmin).toMatchObject({
            firstName: 'Lucas',
            lastName: 'Gama',
            email: 'admin@clinica.com.br',
            isSuperUser: true,
        });

        for (const dept of store.departments.values()) {
            expect(dept.createdById).toBe(result.superAdmin.userId);
        }
        for (const template of store.permissionTemplates.values()) {
            expect(template.createdById).toBe(result.superAdmin.userId);
        }
    });

    it('deve ser idempotente em re-execuções sem duplicar permissões, departamentos ou Super Admin', async () => {
        const env = {
            SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br',
            SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
        };

        const firstRun = await runSeed(env, { store, hashPassword: mockHashPassword });
        expect(firstRun.permissionsInserted).toBe(REQUIRED_PERMISSIONS.length);
        expect(firstRun.departmentsInserted).toBe(REQUIRED_DEPARTMENTS.length);
        expect(firstRun.permissionTemplatesInserted).toBe(REQUIRED_PERMISSION_TEMPLATES.length);
        expect(firstRun.superAdmin.status).toBe('created');

        mockHashPassword.mockClear();

        const secondRun = await runSeed(env, { store, hashPassword: mockHashPassword });
        expect(secondRun.permissionsInserted).toBe(0);
        expect(secondRun.insertedPermissionCodes).toEqual([]);
        expect(secondRun.departmentsInserted).toBe(0);
        expect(secondRun.insertedDepartmentNames).toEqual([]);
        expect(secondRun.permissionTemplatesInserted).toBe(0);
        expect(secondRun.insertedPermissionTemplateNames).toEqual([]);
        expect(secondRun.paymentMethodsInserted).toBe(0);
        expect(secondRun.insertedPaymentMethodNames).toEqual([]);
        expect(secondRun.expenseCategoriesInserted).toBe(0);
        expect(secondRun.insertedExpenseCategoryNames).toEqual([]);
        expect(secondRun.superAdmin).toEqual({
            status: 'already_exists',
            userId: firstRun.superAdmin.userId,
        });
        expect(mockHashPassword).not.toHaveBeenCalled();
    });

    it('deve respeitar unicidade case-insensitive nos departamentos e inserir apenas os faltantes com createdById do Super Admin existente', async () => {
        const existingSuperAdminId = crypto.randomUUID();
        store.users.set('admin@clinica.com.br', {
            id: existingSuperAdminId,
            firstName: 'Admin',
            lastName: 'Sistema',
            email: 'admin@clinica.com.br',
            passwordHash: 'existing-hash',
            isSuperUser: true,
        });

        // Simula departamento já existente com caixa diferente no banco
        store.departments.set('cardiologia', {
            name: 'cardiologia',
            description: 'Descrição customizada existente',
            createdById: null,
        });

        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br',
                SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
            },
            { store, hashPassword: mockHashPassword },
        );

        expect(result.superAdmin).toEqual({
            status: 'already_exists',
            userId: existingSuperAdminId,
        });
        expect(result.departmentsTotal).toBe(REQUIRED_DEPARTMENTS.length);
        expect(result.departmentsInserted).toBe(REQUIRED_DEPARTMENTS.length - 1);
        expect(result.insertedDepartmentNames).not.toContain('Cardiologia');

        // Registro pré-existente não foi sobrescrito
        expect(store.departments.get('cardiologia')).toEqual({
            name: 'cardiologia',
            description: 'Descrição customizada existente',
            createdById: null,
        });

        // Novos departamentos receberam o createdById do Super Admin existente
        expect(store.departments.get('pediatria')?.createdById).toBe(existingSuperAdminId);
        expect(mockHashPassword).not.toHaveBeenCalled();
    });

    it('SEGURANÇA: não deve promover usuário comum em conflito e deve manter createdById null nos departamentos', async () => {
        const regularUserId = crypto.randomUUID();
        store.users.set('comum@clinica.com.br', {
            id: regularUserId,
            firstName: 'Usuário',
            lastName: 'Comum',
            email: 'comum@clinica.com.br',
            passwordHash: 'original-password-hash',
            isSuperUser: false,
        });

        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_EMAIL: 'comum@clinica.com.br',
                SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
            },
            { store, hashPassword: mockHashPassword },
        );

        expect(result.superAdmin).toEqual({
            status: 'conflict_existing_non_super_admin',
            userId: regularUserId,
        });
        expect(store.users.get('comum@clinica.com.br')).toMatchObject({
            isSuperUser: false,
            passwordHash: 'original-password-hash',
        });
        expect(mockHashPassword).not.toHaveBeenCalled();

        expect(result.departmentsInserted).toBe(REQUIRED_DEPARTMENTS.length);
        for (const dept of store.departments.values()) {
            expect(dept.createdById).toBeNull();
        }
    });

    it('deve tratar condição de corrida quando outra instância cria o Super Admin entre o SELECT e o INSERT', async () => {
        const concurrentAdminId = crypto.randomUUID();

        vi.spyOn(store, 'insertSuperAdminIdempotent').mockImplementationOnce(async (data) => {
            store.users.set(data.email, {
                id: concurrentAdminId,
                firstName: data.firstName,
                lastName: data.lastName,
                email: data.email,
                passwordHash: data.passwordHash,
                isSuperUser: true,
            });
            return null;
        });

        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br',
                SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
            },
            { store, hashPassword: mockHashPassword },
        );

        expect(result.superAdmin).toEqual({
            status: 'already_exists',
            userId: concurrentAdminId,
        });
        expect(store.departments.get('cardiologia')?.createdById).toBe(concurrentAdminId);
    });

    it('deve falhar na validação quando apenas e-mail ou apenas senha do Super Admin for informado', async () => {
        await expect(runSeed({ SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br' }, { store, hashPassword: mockHashPassword })).rejects.toBeInstanceOf(ZodError);
        await expect(runSeed({ SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123' }, { store, hashPassword: mockHashPassword })).rejects.toBeInstanceOf(ZodError);
        await expect(
            runSeed(
                {
                    SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br',
                    SEED_SUPER_ADMIN_PASSWORD: '123',
                },
                { store, hashPassword: mockHashPassword },
            ),
        ).rejects.toBeInstanceOf(ZodError);
    });

    it('SEGURANÇA: deve aplicar ARGON2_HASH_OPTIONS no hash padrão quando hashPassword não for injetado', async () => {
        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_EMAIL: 'admin@clinica.com.br',
                SEED_SUPER_ADMIN_PASSWORD: 'StrongPassword@123',
            },
            { store },
        );

        expect(result.superAdmin.status).toBe('created');
        const savedAdmin = store.users.get('admin@clinica.com.br');
        expect(savedAdmin?.passwordHash).toMatch(/^\$argon2id\$/);
        expect(savedAdmin?.passwordHash).toContain(`m=${ARGON2_HASH_OPTIONS.memoryCost}`);
        expect(savedAdmin?.passwordHash).toContain(`t=${ARGON2_HASH_OPTIONS.timeCost}`);
        expect(savedAdmin?.passwordHash).toContain(`p=${ARGON2_HASH_OPTIONS.parallelism}`);
    });
});
