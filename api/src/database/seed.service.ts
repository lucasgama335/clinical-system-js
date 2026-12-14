import { ARGON2_HASH_OPTIONS } from '@/common/infra/providers/hash.provider';
import { emailSchema, strongPasswordSchema } from '@/common/schemas/common.schemas';
import { DatabaseType } from '@/database';
import { permissions, users } from '@/database/schema';
import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

export interface RequiredPermissionDefinition {
    code: string;
    description: string;
}

export const REQUIRED_PERMISSIONS: readonly RequiredPermissionDefinition[] = [
    { code: 'users:show', description: 'Listar e visualizar usuários e seus consentimentos' },
    { code: 'users:create', description: 'Cadastrar novos usuários no sistema' },
    { code: 'users:update', description: 'Editar usuários, alterar status da conta e revogar sessões' },
    { code: 'users:change-email', description: 'Alterar o endereço de e-mail de outros usuários' },
    { code: 'users:delete', description: 'Excluir usuários do sistema' },
    { code: 'departments:show', description: 'Listar e visualizar departamentos' },
    { code: 'departments:create', description: 'Criar novos departamentos' },
    { code: 'departments:update', description: 'Editar departamentos e suas permissões vinculadas' },
    { code: 'departments:delete', description: 'Excluir departamentos' },
    { code: 'permissions:show', description: 'Listar e visualizar o catálogo de permissões' },
    { code: 'user-access:show', description: 'Visualizar acessos, permissões e departamentos de um usuário' },
    { code: 'user-access:manage', description: 'Gerenciar permissões concedidas, negadas e departamentos de usuários' },
    { code: 'audit-logs:show', description: 'Consultar registros da trilha de auditoria LGPD' },
] as const;

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), schema);

export const seedEnvSchema = z
    .object({
        SEED_SUPER_ADMIN_FIRST_NAME: emptyToUndefined(
            z
                .string()
                .trim()
                .min(2, 'O nome do Super Admin deve ter no mínimo 2 caracteres.')
                .max(100, 'O nome do Super Admin deve ter no máximo 100 caracteres.')
                .default('Admin'),
        ),
        SEED_SUPER_ADMIN_LAST_NAME: emptyToUndefined(
            z
                .string()
                .trim()
                .min(2, 'O sobrenome do Super Admin deve ter no mínimo 2 caracteres.')
                .max(100, 'O sobrenome do Super Admin deve ter no máximo 100 caracteres.')
                .default('Sistema'),
        ),
        SEED_SUPER_ADMIN_EMAIL: emptyToUndefined(emailSchema.optional()),
        SEED_SUPER_ADMIN_PASSWORD: emptyToUndefined(strongPasswordSchema.optional()),
    })
    .superRefine((data, ctx) => {
        const hasEmail = Boolean(data.SEED_SUPER_ADMIN_EMAIL);
        const hasPassword = Boolean(data.SEED_SUPER_ADMIN_PASSWORD);

        if (hasEmail && !hasPassword) {
            ctx.addIssue({
                code: 'custom',
                path: ['SEED_SUPER_ADMIN_PASSWORD'],
                message: 'SEED_SUPER_ADMIN_PASSWORD é obrigatório quando SEED_SUPER_ADMIN_EMAIL é informado.',
            });
        }

        if (!hasEmail && hasPassword) {
            ctx.addIssue({
                code: 'custom',
                path: ['SEED_SUPER_ADMIN_EMAIL'],
                message: 'SEED_SUPER_ADMIN_EMAIL é obrigatório quando SEED_SUPER_ADMIN_PASSWORD é informado.',
            });
        }
    });

export type SeedEnv = z.infer<typeof seedEnvSchema>;

export interface ISeedStore {
    insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]>;
    findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null>;
    insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null>;
}

export class DrizzleSeedStore implements ISeedStore {
    constructor(private readonly db: DatabaseType) {}

    async insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }

        const inserted = await this.db
            .insert(permissions)
            .values(items.map((item) => ({ code: item.code, description: item.description })))
            .onConflictDoNothing({ target: permissions.code })
            .returning({ code: permissions.code });

        return inserted.map((row) => row.code);
    }

    async findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null> {
        const [user] = await this.db.select({ id: users.id, isSuperUser: users.isSuperUser }).from(users).where(eq(users.email, email)).limit(1);

        return user ?? null;
    }

    async insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null> {
        const [created] = await this.db
            .insert(users)
            .values({
                firstName: data.firstName,
                lastName: data.lastName,
                email: data.email,
                passwordHash: data.passwordHash,
                isEmailConfirmed: true,
                isSuperUser: true,
                isActive: true,
            })
            .onConflictDoNothing({ target: users.email })
            .returning({ id: users.id });

        return created?.id ?? null;
    }
}

export type SuperAdminSeedStatus = 'created' | 'already_exists' | 'skipped_no_credentials' | 'conflict_existing_non_super_admin';

export interface SeedResult {
    permissionsTotal: number;
    permissionsInserted: number;
    insertedPermissionCodes: string[];
    superAdmin: {
        status: SuperAdminSeedStatus;
        userId?: string;
    };
}

export interface RunSeedDependencies {
    store: ISeedStore;
    hashPassword?: (plainText: string) => Promise<string>;
}

export async function runSeed(
    rawEnv: Record<string, string | undefined>,
    { store, hashPassword = (plain) => argon2.hash(plain, ARGON2_HASH_OPTIONS) }: RunSeedDependencies,
): Promise<SeedResult> {
    const parsedEnv = seedEnvSchema.parse(rawEnv);

    // 1. Insere as 13 permissões obrigatórias de forma idempotente (ON CONFLICT DO NOTHING)
    const insertedPermissionCodes = await store.insertPermissionsIdempotent(REQUIRED_PERMISSIONS);

    // 2. Super Admin é opcional se nenhuma credencial de seed for informada (ex.: re-execução em deploy apenas para sincronizar permissões)
    if (!parsedEnv.SEED_SUPER_ADMIN_EMAIL || !parsedEnv.SEED_SUPER_ADMIN_PASSWORD) {
        return {
            permissionsTotal: REQUIRED_PERMISSIONS.length,
            permissionsInserted: insertedPermissionCodes.length,
            insertedPermissionCodes,
            superAdmin: { status: 'skipped_no_credentials' },
        };
    }

    // 3. Verifica se já existe antes de gastar CPU com Argon2 ou arriscar sobrescrever senha/privilégios
    const existingUser = await store.findUserByEmail(parsedEnv.SEED_SUPER_ADMIN_EMAIL);
    if (existingUser) {
        return {
            permissionsTotal: REQUIRED_PERMISSIONS.length,
            permissionsInserted: insertedPermissionCodes.length,
            insertedPermissionCodes,
            superAdmin: {
                status: existingUser.isSuperUser ? 'already_exists' : 'conflict_existing_non_super_admin',
                userId: existingUser.id,
            },
        };
    }

    const passwordHash = await hashPassword(parsedEnv.SEED_SUPER_ADMIN_PASSWORD);

    const createdId = await store.insertSuperAdminIdempotent({
        firstName: parsedEnv.SEED_SUPER_ADMIN_FIRST_NAME,
        lastName: parsedEnv.SEED_SUPER_ADMIN_LAST_NAME,
        email: parsedEnv.SEED_SUPER_ADMIN_EMAIL,
        passwordHash,
    });

    if (!createdId) {
        // Outra instância concorrente criou o usuário entre o SELECT e o INSERT
        const concurrentUser = await store.findUserByEmail(parsedEnv.SEED_SUPER_ADMIN_EMAIL);
        return {
            permissionsTotal: REQUIRED_PERMISSIONS.length,
            permissionsInserted: insertedPermissionCodes.length,
            insertedPermissionCodes,
            superAdmin: {
                status: concurrentUser && !concurrentUser.isSuperUser ? 'conflict_existing_non_super_admin' : 'already_exists',
                userId: concurrentUser?.id,
            },
        };
    }

    return {
        permissionsTotal: REQUIRED_PERMISSIONS.length,
        permissionsInserted: insertedPermissionCodes.length,
        insertedPermissionCodes,
        superAdmin: {
            status: 'created',
            userId: createdId,
        },
    };
}
