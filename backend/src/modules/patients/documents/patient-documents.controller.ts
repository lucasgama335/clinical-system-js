import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { CreatePatientDocumentDTO, PatientDocumentsListQuery, UpdatePatientDocumentDTO } from './patient-documents.schemas';
import { PatientDocumentsService } from './patient-documents.service';

export class PatientDocumentsController {
    constructor(private readonly documentsService: PatientDocumentsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { type, search, page, limit } = getValidatedQuery<PatientDocumentsListQuery>(req);
        const result = await this.documentsService.list(id, req.user.id, { type, search, page, limit });
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const document = await this.documentsService.show(id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ document });
    };

    printOne = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const document = await this.documentsService.printOne(id, documentId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ document });
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const payload = req.body as CreatePatientDocumentDTO;
        const document = await this.documentsService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ document });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        const payload = req.body as UpdatePatientDocumentDTO;
        const document = await this.documentsService.update(id, documentId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ document });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, documentId } = req.params as { id: string; documentId: string };
        await this.documentsService.delete(id, documentId, req.user.id);
        return res.status(204).send();
    };
}
