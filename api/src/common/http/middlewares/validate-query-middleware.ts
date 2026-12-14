import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

export const validateQueryMiddleware = <T extends z.ZodTypeAny>(schema: T) => {
    return async (req: Request, _res: Response, next: NextFunction) => {
        try {
            const parsedQuery = await schema.parseAsync(req.query);

            // No Express 5, req.query é um getter no prototype que re-parseia a URL a cada acesso.
            // Definir a propriedade diretamente na instância de req preserva os tipos convertidos
            // pelo Zod (boolean, number, Date, defaults) e remove campos não declarados.
            Object.defineProperty(req, 'query', {
                value: parsedQuery,
                writable: true,
                enumerable: true,
                configurable: true,
            });

            return next();
        } catch (error) {
            return next(error);
        }
    };
};
