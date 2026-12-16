import { Request } from 'express';

/**
 * Lê `req.query` já validada e substituída por `validateQueryMiddleware`.
 */
export function getValidatedQuery<T>(req: Request): T {
    return req.query as unknown as T;
}

/**
 * Lê `req.params` já validada por `validateParamsMiddleware`.
 */
export function getValidatedParams<T>(req: Request): T {
    return req.params as unknown as T;
}
