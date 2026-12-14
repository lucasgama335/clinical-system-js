import { resolveRequestIp } from '@/common/utils/normalize-ip';
import { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import { requestContextStorage } from '../request-context';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;
export const MAX_USER_AGENT_LENGTH = 512;

function resolveRequestId(headerValue: string | string[] | undefined): string {
    if (typeof headerValue === 'string') {
        const trimmed = headerValue.trim();
        if (SAFE_REQUEST_ID_REGEX.test(trimmed)) {
            return trimmed;
        }
    }
    return crypto.randomUUID();
}

export function normalizeUserAgent(headerValue: string | string[] | undefined): string | null {
    if (typeof headerValue !== 'string') {
        return null;
    }

    const trimmed = headerValue.trim();
    if (trimmed.length === 0) {
        return null;
    }

    return trimmed.length > MAX_USER_AGENT_LENGTH ? trimmed.slice(0, MAX_USER_AGENT_LENGTH) : trimmed;
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    const ipAddress = resolveRequestIp(req);
    const userAgent = normalizeUserAgent(req.headers['user-agent']);

    res.setHeader('X-Request-Id', requestId);

    requestContextStorage.run(
        {
            requestId,
            ipAddress,
            userAgent,
        },
        () => next(),
    );
}
