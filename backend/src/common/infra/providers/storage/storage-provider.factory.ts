import { env } from '@/env';
import { LocalStorageProvider } from './local-storage.provider';
import { S3StorageProvider } from './s3-storage.provider';
import type { IStorageProvider } from './storage.provider';

export function createStorageProvider(): IStorageProvider {
    switch (env.STORAGE_DRIVER) {
        case 'local':
            return new LocalStorageProvider(env.STORAGE_LOCAL_DIR);

        case 's3': {
            const { S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;

            if (!S3_BUCKET || !S3_REGION || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
                throw new Error('Configuração S3 incompleta: S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY são obrigatórias quando STORAGE_DRIVER=s3.');
            }

            return new S3StorageProvider({
                bucket: S3_BUCKET,
                region: S3_REGION,
                accessKeyId: S3_ACCESS_KEY_ID,
                secretAccessKey: S3_SECRET_ACCESS_KEY,
                ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
                forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
            });
        }

        default: {
            const exhaustiveCheck: never = env.STORAGE_DRIVER;
            throw new Error(`Driver de armazenamento não suportado: ${String(exhaustiveCheck)}`);
        }
    }
}
