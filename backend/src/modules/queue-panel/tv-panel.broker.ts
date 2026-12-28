import { redisClient } from '@/common/infra/redis-client.provider';
import { logger } from '@/common/utils/logger';
import { Request, Response } from 'express';
import crypto from 'node:crypto';
import type Redis from 'ioredis';

export type TvPanelEventType = 'panel.called' | 'panel.updated' | 'panel.config_changed' | 'panel.revoked';

export interface TvPanelEvent {
    type: TvPanelEventType;
    displayId?: string;
    deviceId?: string;
    at?: string;
}

interface StoredTvPanelEvent extends TvPanelEvent {
    at: string;
    sourceId: string;
}

interface SseConnection {
    id: string;
    res: Response;
    displayId: string;
    deviceId: string;
    heartbeat: NodeJS.Timeout;
}

const CHANNEL = 'tv-panel:events';
const HEARTBEAT_MS = 25_000;
const ERROR_LOG_INTERVAL_MS = 60_000;

export class TvPanelBroker {
    private readonly connections = new Map<string, SseConnection>();
    private readonly instanceId = crypto.randomUUID();
    private subscriber: Redis | null = null;
    private subscriberStarting: Promise<void> | null = null;
    private subscriberSubscribed = false;
    private lastSubscriberErrorLog = 0;

    async publish(event: TvPanelEvent): Promise<void> {
        const payload: StoredTvPanelEvent = {
            ...event,
            at: event.at ?? new Date().toISOString(),
            sourceId: this.instanceId,
        };
        this.dispatch(payload);
        await this.publishToRedis(payload);
    }

    publishSoon(event: TvPanelEvent): void {
        void this.publish(event).catch((error) => logger.warn({ err: error }, '[TV Panel] Erro ao publicar evento.'));
    }

    registerConnection(req: Request, res: Response, identity: { displayId: string; deviceId: string }): void {
        if (req.destroyed || res.destroyed || res.writableEnded || res.closed) {
            return;
        }
        const MAX_GLOBAL_SSE_CONNECTIONS = 500;
        const MAX_CONNECTIONS_PER_DEVICE = 3;
        const MAX_WRITABLE_BUFFER_BYTES = 64 * 1024;

        const sameDeviceConnections = [...this.connections.values()].filter((conn) => conn.deviceId === identity.deviceId);
        while (sameDeviceConnections.length >= MAX_CONNECTIONS_PER_DEVICE) {
            const oldest = sameDeviceConnections.shift();
            if (oldest) {
                this.removeConnection(oldest.id);
            }
        }
        if (this.connections.size >= MAX_GLOBAL_SSE_CONNECTIONS) {
            res.status(503).json({ status: 'error', message: 'Limite de conexões de painéis atingido.' });
            return;
        }

        res.setTimeout(0);
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        res.write('retry: 4000\n\n');
        res.write(`event: connected\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

        const connectionId = crypto.randomUUID();
        const heartbeat = setInterval(() => {
            if (res.destroyed || res.writableEnded || res.closed || res.writableNeedDrain || res.writableLength > MAX_WRITABLE_BUFFER_BYTES) {
                this.removeConnection(connectionId);
                return;
            }
            try {
                res.write(': ping\n\n');
            } catch {
                this.removeConnection(connectionId);
            }
        }, HEARTBEAT_MS);
        heartbeat.unref();

        this.connections.set(connectionId, {
            id: connectionId,
            res,
            displayId: identity.displayId,
            deviceId: identity.deviceId,
            heartbeat,
        });

        const cleanup = () => this.removeConnection(connectionId);
        req.on('close', cleanup);
        res.on('close', cleanup);
        res.on('error', cleanup);

        void this.ensureSubscriber();
    }

    closeDisplayConnections(displayId: string, deviceId?: string): void {
        for (const connection of [...this.connections.values()]) {
            if (connection.displayId !== displayId) continue;
            if (deviceId && connection.deviceId !== deviceId) continue;
            this.removeConnection(connection.id);
        }
    }

    closeAll(): void {
        for (const connection of [...this.connections.values()]) {
            this.removeConnection(connection.id);
        }
    }

    shutdown(): void {
        this.closeAll();
        this.subscriberSubscribed = false;
        if (this.subscriber) {
            try {
                this.subscriber.removeAllListeners();
                this.subscriber.disconnect();
            } catch {
                // melhor esforço no encerramento
            }
            this.subscriber = null;
        }
    }

    private removeConnection(connectionId: string): void {
        const connection = this.connections.get(connectionId);
        if (!connection) return;
        this.connections.delete(connectionId);
        clearInterval(connection.heartbeat);
        try {
            connection.res.end();
        } catch {
            // conexão já encerrada
        }
    }

    private dispatch(event: TvPanelEvent): void {
        if (event.type === 'panel.revoked') {
            for (const connection of [...this.connections.values()]) {
                const matchesDevice = !event.deviceId || connection.deviceId === event.deviceId;
                const matchesDisplay = !event.displayId || connection.displayId === event.displayId;
                if (!matchesDevice || !matchesDisplay) continue;
                try {
                    connection.res.write(`event: panel.revoked\ndata: ${JSON.stringify({ at: event.at })}\n\n`);
                } catch {
                    // ignore
                }
                this.removeConnection(connection.id);
            }
            return;
        }
        for (const connection of this.connections.values()) {
            if (event.displayId && connection.displayId !== event.displayId) continue;
            if (event.deviceId && connection.deviceId !== event.deviceId) continue;
            if (
                connection.res.destroyed ||
                connection.res.writableEnded ||
                connection.res.closed ||
                connection.res.writableNeedDrain ||
                connection.res.writableLength > 64 * 1024
            ) {
                this.removeConnection(connection.id);
                continue;
            }
            try {
                connection.res.write(`event: ${event.type}\ndata: ${JSON.stringify({ at: event.at })}\n\n`);
            } catch {
                this.removeConnection(connection.id);
            }
        }
    }

    private async publishToRedis(event: StoredTvPanelEvent): Promise<void> {
        try {
            await redisClient.publish(CHANNEL, JSON.stringify(event));
        } catch (error) {
            const now = Date.now();
            if (now - this.lastSubscriberErrorLog > ERROR_LOG_INTERVAL_MS) {
                this.lastSubscriberErrorLog = now;
                logger.warn({ err: error }, '[TV Panel] Redis indisponível para publicar evento; usando entrega local fail-open.');
            }
        }
    }

    private async ensureSubscriber(): Promise<void> {
        if (this.subscriberSubscribed) return;
        if (this.subscriberStarting) return this.subscriberStarting;
        this.subscriberStarting = this.startSubscriber().finally(() => {
            this.subscriberStarting = null;
        });
        return this.subscriberStarting;
    }

    private async startSubscriber(): Promise<void> {
        if (!this.subscriber) {
            const subscriber = redisClient.duplicate();
            subscriber.on('error', (error) => {
                const now = Date.now();
                if (now - this.lastSubscriberErrorLog > ERROR_LOG_INTERVAL_MS) {
                    this.lastSubscriberErrorLog = now;
                    logger.warn({ err: error }, '[TV Panel] Erro na conexão dedicada do Redis Pub/Sub; eventos seguirão em modo local.');
                }
            });
            subscriber.on('ready', () => {
                void subscriber
                    .subscribe(CHANNEL)
                    .then(() => {
                        this.subscriberSubscribed = true;
                    })
                    .catch((error) => logger.warn({ err: error }, '[TV Panel] Falha ao assinar canal de eventos.'));
            });
            subscriber.on('message', (channel, message) => {
                if (channel !== CHANNEL) return;
                try {
                    const parsed = JSON.parse(message) as StoredTvPanelEvent;
                    if (parsed.sourceId === this.instanceId) return;
                    this.dispatch(parsed);
                } catch {
                    // mensagem inválida ignorada
                }
            });
            this.subscriber = subscriber;
            try {
                await subscriber.connect();
            } catch (error) {
                const now = Date.now();
                if (now - this.lastSubscriberErrorLog > ERROR_LOG_INTERVAL_MS) {
                    this.lastSubscriberErrorLog = now;
                    logger.warn({ err: error }, '[TV Panel] Redis Pub/Sub indisponível no início; SSE seguirá fail-open.');
                }
            }
        }
    }
}
