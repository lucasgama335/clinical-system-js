import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { ISeedStore, REQUIRED_PERMISSIONS, RequiredPermissionDefinition, runSeed } from '../seed.service';

class InMemorySeedStore implements ISeedStore {
    public permissions = new Map<string, string>();
    public users = new Map<string, { id: string; firstName: string; lastName: string; email: string; passwordHash: string; isSuperUser: boolean }>();

    async insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]> {
        const inserted: string[] = [];
        for (const item of items) {
            if (!this.permissions.has(item.code)) {
                this.permissions.set(item.code, item.description);
                inserted.push(item.code);
            }
        }
        return inserted;
    }

    async findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null> {
        const found = this.users.get(email);
        return found ? { id: found.id, isSuperUser: found.isSuperUser } : null;
    }

    async insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null> {
        if (this.users.has(data.email)) {
            return null;
        }
        const id = crypto.randomUUID();
        this.users.set(data.email, { id, ...data, isSuperUser: true });
        return id;
    }
}

describe('[UNIT TEST]: Database Seed (Permissões Obrigatórias & Super Admin)', () => {
    let store: InMemorySeedStore;
    let hashPassword: ReturnType<typeof vi.fn<(plain: string) => Promise<string>>>;

    beforeEach(() => {
        store = new InMemorySeedStore();
        hashPassword = vi.fn(async (plain: string) => `$argon2id$hashed:${plain}`);
    });

    it('deve inserir as 13 permissões e criar o Super Admin na 1ª execução e ser totalmente idempotente na 2ª execução', async () => {
        const seedEnv = {
            SEED_SUPER_ADMIN_FIRST_NAME: 'Lucas',
            SEED_SUPER_ADMIN_LAST_NAME: 'Admin',
            SEED_SUPER_ADMIN_EMAIL: '  ADMIN@Vertice.COM  ',
            SEED_SUPER_ADMIN_PASSWORD: 'SuperPassword@123',
        };

        const first = await runSeed(seedEnv, { store, hashPassword });

        expect(first.permissionsTotal).toBe(13);
        expect(first.permissionsInserted).toBe(13);
        expect(first.superAdmin.status).toBe('created');
        expect(first.superAdmin.userId).toBeDefined();
        expect(store.permissions.size).toBe(REQUIRED_PERMISSIONS.length);
        expect(store.users.get('admin@vertice.com')).toMatchObject({
            firstName: 'Lucas',
            lastName: 'Admin',
            email: 'admin@vertice.com',
            passwordHash: '$argon2id$hashed:SuperPassword@123',
            isSuperUser: true,
        });
        expect(hashPassword).toHaveBeenCalledTimes(1);

        // 2ª execução: não duplica permissões, não re-hasheia nem sobrescreve a senha do Super Admin
        const second = await runSeed({ ...seedEnv, SEED_SUPER_ADMIN_PASSWORD: 'OutraSenha@999' }, { store, hashPassword });

        expect(second.permissionsInserted).toBe(0);
        expect(second.superAdmin).toEqual({
            status: 'already_exists',
            userId: first.superAdmin.userId,
        });
        expect(store.users.get('admin@vertice.com')?.passwordHash).toBe('$argon2id$hashed:SuperPassword@123');
        expect(hashPassword).toHaveBeenCalledTimes(1);
    });

    it('deve sincronizar apenas as permissões quando nenhuma credencial de Super Admin for informada', async () => {
        const result = await runSeed({}, { store, hashPassword });

        expect(result.permissionsInserted).toBe(13);
        expect(result.superAdmin).toEqual({ status: 'skipped_no_credentials' });
        expect(store.users.size).toBe(0);
        expect(hashPassword).not.toHaveBeenCalled();
    });

    it('SEGURANÇA: não deve promover automaticamente nem alterar a senha de um usuário comum que já possua o mesmo e-mail', async () => {
        const existingId = crypto.randomUUID();
        store.users.set('admin@vertice.com', {
            id: existingId,
            firstName: 'Comum',
            lastName: 'User',
            email: 'admin@vertice.com',
            passwordHash: '$argon2id$original-hash',
            isSuperUser: false,
        });

        const result = await runSeed(
            {
                SEED_SUPER_ADMIN_EMAIL: 'admin@vertice.com',
                SEED_SUPER_ADMIN_PASSWORD: 'SuperPassword@123',
            },
            { store, hashPassword },
        );

        expect(result.superAdmin).toEqual({
            status: 'conflict_existing_non_super_admin',
            userId: existingId,
        });
        expect(store.users.get('admin@vertice.com')?.isSuperUser).toBe(false);
        expect(store.users.get('admin@vertice.com')?.passwordHash).toBe('$argon2id$original-hash');
        expect(hashPassword).not.toHaveBeenCalled();
    });

    it.each([
        { SEED_SUPER_ADMIN_EMAIL: 'admin@vertice.com' },
        { SEED_SUPER_ADMIN_PASSWORD: 'SuperPassword@123' },
        { SEED_SUPER_ADMIN_EMAIL: 'email-invalido', SEED_SUPER_ADMIN_PASSWORD: 'SuperPassword@123' },
        { SEED_SUPER_ADMIN_EMAIL: 'admin@vertice.com', SEED_SUPER_ADMIN_PASSWORD: 'fraca' },
    ])('deve falhar na validação Zod quando as variáveis do Super Admin estiverem incompletas ou inválidas (%o)', async (invalidEnv) => {
        await expect(runSeed(invalidEnv, { store, hashPassword })).rejects.toBeInstanceOf(ZodError);
        expect(store.permissions.size).toBe(0);
    });
});
