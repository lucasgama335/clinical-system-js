import { logger } from '@/common/utils/logger';
import { Request, Response } from 'express';
import type { CreateDocumentSignatureDTO, UploadDocumentSignatureDTO } from './document-signatures.schemas';
import type { DocumentSignatureService } from './document-signatures.service';

export class DocumentSignaturesController {
    constructor(private readonly service: DocumentSignatureService) {}

    createForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const signature = await this.service.createForDocument(id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    uploadForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const { uploadId } = req.body as UploadDocumentSignatureDTO;
        const signature = await this.service.uploadSignedForDocument(id, documentId, uploadId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    getForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const signature = await this.service.getForDocument(id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    resendForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const signature = await this.service.resendForTarget('patient_document', id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    syncForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const signature = await this.service.syncForTarget('patient_document', id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    cancelForDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const signature = await this.service.cancelForTarget('patient_document', id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    createForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const { includeProfessionalSignature } = req.body as CreateDocumentSignatureDTO;
        const signature = await this.service.createForEvolution(id, evolutionId, includeProfessionalSignature, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    uploadForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const { uploadId } = req.body as UploadDocumentSignatureDTO;
        const signature = await this.service.uploadSignedForEvolution(id, evolutionId, uploadId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    getForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const signature = await this.service.getForEvolution(id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    resendForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const signature = await this.service.resendForTarget('clinical_evolution', id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    syncForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const signature = await this.service.syncForTarget('clinical_evolution', id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    cancelForEvolution = async (req: Request, res: Response): Promise<Response> => {
        const { id, evolutionId } = req.params as { id: string; evolutionId: string };
        const signature = await this.service.cancelForTarget('clinical_evolution', id, evolutionId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    createForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const signature = await this.service.createForBudgetContract(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    uploadForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const { uploadId } = req.body as UploadDocumentSignatureDTO;
        const signature = await this.service.uploadSignedForBudgetContract(id, budgetId, uploadId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ signature });
    };

    getForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const signature = await this.service.getForBudgetContract(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    resendForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const signature = await this.service.resendForTarget('budget_contract', id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    syncForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const signature = await this.service.syncForTarget('budget_contract', id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    cancelForBudgetContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = req.params as { id: string; budgetId: string };
        const signature = await this.service.cancelForTarget('budget_contract', id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ signature });
    };

    handleWebhook = async (req: Request, res: Response): Promise<Response> => {
        const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
        const rawSignature = req.headers['x-autentique-signature'];
        const signatureHeader = Array.isArray(rawSignature) ? rawSignature[0] : rawSignature;
        const received = await this.service.receiveWebhook(rawBody, signatureHeader);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json({ received: true, duplicate: received.duplicate });
        if (received.event && received.eventRecordId) {
            const eventRecordId = received.eventRecordId;
            const event = received.event;
            setImmediate(() => {
                void this.service.processWebhookEvent(eventRecordId, event).catch((error: unknown) => {
                    logger.error({ err: error, eventId: event.eventId }, '[DocumentSignatures] Erro inesperado ao processar webhook em background.');
                });
            });
        }
        return res;
    };
}
