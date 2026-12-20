import { beforeEach, describe, expect, it, vi } from 'vitest';

const envState = vi.hoisted(() => ({
    env: {
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: './storage/uploads',
        S3_BUCKET: undefined as string | undefined,
        S3_REGION: undefined as string | undefined,
        S3_ACCESS_KEY_ID: undefined as string | undefined,
        S3_SECRET_ACCESS_KEY: undefined as string | undefined,
        S3_ENDPOINT: undefined as string | undefined,
        S3_FORCE_PATH_STYLE: 'false',
    },
}));

vi.mock('@/env', () => ({ env: envState.env }));

const storageMocks = vi.hoisted(() => ({
    LocalStorageProvider: vi.fn(function (this: unknown, baseDir: string) {
        return { driver: 'local', baseDir };
    }),
    S3StorageProvider: vi.fn(function (this: unknown, config: unknown) {
        return { driver: 's3', config };
    }),
}));

vi.mock('../storage/local-storage.provider', () => ({
    LocalStorageProvider: storageMocks.LocalStorageProvider,
}));

vi.mock('../storage/s3-storage.provider', () => ({
    S3StorageProvider: storageMocks.S3StorageProvider,
}));

import { createStorageProvider } from '../storage/storage-provider.factory';

function setEnv(overrides: Partial<typeof envState.env> = {}): void {
    Object.assign(envState.env, {
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: './storage/uploads',
        S3_BUCKET: undefined,
        S3_REGION: undefined,
        S3_ACCESS_KEY_ID: undefined,
        S3_SECRET_ACCESS_KEY: undefined,
        S3_ENDPOINT: undefined,
        S3_FORCE_PATH_STYLE: 'false',
        ...overrides,
    });
}

describe('[UNIT TEST]: createStorageProvider', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setEnv();
    });

    it('deve retornar LocalStorageProvider com STORAGE_LOCAL_DIR quando driver local', () => {
        setEnv({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: '/var/uploads' });

        const provider = createStorageProvider();

        expect(storageMocks.LocalStorageProvider).toHaveBeenCalledWith('/var/uploads');
        expect(storageMocks.S3StorageProvider).not.toHaveBeenCalled();
        expect(provider).toEqual({ driver: 'local', baseDir: '/var/uploads' });
    });

    it('deve retornar S3StorageProvider com configuração completa, endpoint e forcePathStyle', () => {
        setEnv({
            STORAGE_DRIVER: 's3',
            S3_BUCKET: 'bucket',
            S3_REGION: 'us-east-1',
            S3_ACCESS_KEY_ID: 'access',
            S3_SECRET_ACCESS_KEY: 'secret',
            S3_ENDPOINT: 'https://minio.local',
            S3_FORCE_PATH_STYLE: 'true',
        });

        const provider = createStorageProvider();

        expect(storageMocks.S3StorageProvider).toHaveBeenCalledWith({
            bucket: 'bucket',
            region: 'us-east-1',
            accessKeyId: 'access',
            secretAccessKey: 'secret',
            endpoint: 'https://minio.local',
            forcePathStyle: true,
        });
        expect(provider).toEqual({
            driver: 's3',
            config: {
                bucket: 'bucket',
                region: 'us-east-1',
                accessKeyId: 'access',
                secretAccessKey: 'secret',
                endpoint: 'https://minio.local',
                forcePathStyle: true,
            },
        });
    });

    it('deve omitir endpoint e usar forcePathStyle false quando não configurados', () => {
        setEnv({
            STORAGE_DRIVER: 's3',
            S3_BUCKET: 'bucket',
            S3_REGION: 'us-east-1',
            S3_ACCESS_KEY_ID: 'access',
            S3_SECRET_ACCESS_KEY: 'secret',
            S3_FORCE_PATH_STYLE: 'false',
        });

        createStorageProvider();

        const config = storageMocks.S3StorageProvider.mock.calls[0]?.[0] as Record<string, unknown>;
        expect(config).toEqual({
            bucket: 'bucket',
            region: 'us-east-1',
            accessKeyId: 'access',
            secretAccessKey: 'secret',
            forcePathStyle: false,
        });
        expect(config).not.toHaveProperty('endpoint');
    });

    it.each([
        { field: 'S3_BUCKET', value: undefined },
        { field: 'S3_REGION', value: undefined },
        { field: 'S3_ACCESS_KEY_ID', value: undefined },
        { field: 'S3_SECRET_ACCESS_KEY', value: undefined },
        { field: 'S3_BUCKET', value: '' },
    ])('deve lançar erro de configuração S3 incompleta quando $field está ausente', ({ field, value }) => {
        setEnv({
            STORAGE_DRIVER: 's3',
            S3_BUCKET: 'bucket',
            S3_REGION: 'us-east-1',
            S3_ACCESS_KEY_ID: 'access',
            S3_SECRET_ACCESS_KEY: 'secret',
            [field]: value,
        });

        expect(() => createStorageProvider()).toThrow(
            'Configuração S3 incompleta: S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY são obrigatórias quando STORAGE_DRIVER=s3.',
        );
        expect(storageMocks.S3StorageProvider).not.toHaveBeenCalled();
    });

    it('deve lançar erro para driver não suportado', () => {
        setEnv({ STORAGE_DRIVER: 'azure' });

        expect(() => createStorageProvider()).toThrow('Driver de armazenamento não suportado: azure');
    });
});
