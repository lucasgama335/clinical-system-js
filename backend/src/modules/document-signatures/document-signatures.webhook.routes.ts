import express, { Router } from 'express';
import { documentSignaturesController } from './document-signatures.composition';

/**
 * Rota pública (sem autenticação) para webhooks da Autentique.
 * Montada em /api/public/webhooks/autentique; o corpo é lido em bruto para validação HMAC.
 */
export const documentSignaturesWebhookRoutes = Router();

documentSignaturesWebhookRoutes.post('/', express.raw({ type: 'application/json', limit: '1mb' }), documentSignaturesController.handleWebhook);
