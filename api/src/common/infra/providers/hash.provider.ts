import { AppError } from '@/common/exceptions/AppError';
import { env } from '@/env';
import argon2 from 'argon2';

export interface IHashProvider {
    hash(plainText: string): Promise<string>;
    compare(plainText: string, hashedValue: string): Promise<boolean>;
}

export interface Argon2ProviderOptions {
    maxConcurrent?: number;
    maxQueueSize?: number;
    hashFn?: (plainText: string) => Promise<string>;
    verifyFn?: (hashedValue: string, plainText: string) => Promise<boolean>;
}

// Parâmetros explícitos OWASP Password Storage Cheat Sheet (Argon2id: 19 MiB, 2 iterações, 1 thread).
// Evita deriva de custo entre versões do pacote argon2 e garante previsibilidade de RAM/CPU em VPS enxutas.
export const ARGON2_HASH_OPTIONS = {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
} as const;

export class Argon2Provider implements IHashProvider {
    private readonly maxConcurrent: number;
    private readonly maxQueueSize: number;
    private readonly hashFn: (plainText: string) => Promise<string>;
    private readonly verifyFn: (hashedValue: string, plainText: string) => Promise<boolean>;

    private activeCount = 0;
    private readonly waitQueue: Array<() => void> = [];

    constructor(options: Argon2ProviderOptions = {}) {
        this.maxConcurrent = Math.max(1, options.maxConcurrent ?? env.ARGON2_MAX_CONCURRENT);
        this.maxQueueSize = Math.max(0, options.maxQueueSize ?? env.ARGON2_MAX_QUEUE_SIZE);
        this.hashFn = options.hashFn ?? ((plainText) => argon2.hash(plainText, ARGON2_HASH_OPTIONS));
        this.verifyFn = options.verifyFn ?? ((hashedValue, plainText) => argon2.verify(hashedValue, plainText));
    }

    private async acquire(): Promise<void> {
        if (this.activeCount < this.maxConcurrent) {
            this.activeCount += 1;
            return;
        }

        if (this.waitQueue.length >= this.maxQueueSize) {
            throw new AppError('Serviço temporariamente sobrecarregado. Tente novamente em instantes.', 503);
        }

        await new Promise<void>((resolve) => {
            this.waitQueue.push(resolve);
        });
    }

    private release(): void {
        const next = this.waitQueue.shift();
        if (next) {
            // Transfere o slot diretamente ao próximo da fila (impede furar fila)
            next();
            return;
        }
        this.activeCount -= 1;
    }

    private async runLimited<T>(task: () => Promise<T>): Promise<T> {
        await this.acquire();
        try {
            return await task();
        } finally {
            this.release();
        }
    }

    hash(plainText: string): Promise<string> {
        return this.runLimited(() => this.hashFn(plainText));
    }

    compare(plainText: string, hashedValue: string): Promise<boolean> {
        return this.runLimited(() => this.verifyFn(hashedValue, plainText));
    }
}
