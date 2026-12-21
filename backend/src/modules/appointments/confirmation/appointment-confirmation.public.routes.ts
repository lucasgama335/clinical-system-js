import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { Router } from 'express';
import z from 'zod';
import { appointmentConfirmationPublicController } from './appointment-confirmation.composition';
import { appointmentConfirmationLimiters } from './appointment-confirmation.limiters';

const appointmentConfirmationTokenParamSchema = z.object({
    token: z
        .string()
        .trim()
        .min(20, 'Token inválido.')
        .max(1000, 'Token inválido.')
        .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, 'Token inválido.'),
});

/**
 * Rotas públicas (sem autenticação) para o paciente consultar e confirmar a consulta pelo link recebido no WhatsApp.
 * Montadas em /api/public/appointments/confirm.
 */
export const appointmentConfirmationPublicRoutes = Router();

appointmentConfirmationPublicRoutes.get(
    '/:token',
    appointmentConfirmationLimiters.byIp.middleware,
    validateParamsMiddleware(appointmentConfirmationTokenParamSchema),
    appointmentConfirmationPublicController.getState,
);
appointmentConfirmationPublicRoutes.post(
    '/:token',
    appointmentConfirmationLimiters.byIp.middleware,
    validateParamsMiddleware(appointmentConfirmationTokenParamSchema),
    appointmentConfirmationPublicController.confirm,
);
