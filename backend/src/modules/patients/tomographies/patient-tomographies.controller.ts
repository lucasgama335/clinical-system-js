import { AppError } from '@/common/exceptions/AppError';
import { getValidatedParams, getValidatedQuery } from '@/common/http/typed-request';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import {
    CreatePatientTomographyImportDTO,
    PatientTomographiesListQuery,
    PatientTomographyImportParams,
    PatientTomographyImportsListQuery,
    PatientTomographyInstanceParams,
    PatientTomographyParams,
    UpdatePatientTomographyAnnotationsDTO,
    UpdatePatientTomographyDTO,
} from './patient-tomographies.schemas';
import { PatientTomographiesService } from './patient-tomographies.service';

function isPrematureCloseError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ERR_STREAM_PREMATURE_CLOSE';
}

function sanitizeHeaderFilename(value: string): string {
    return value.replace(/[^\w.-]/g, '_') || 'arquivo.dcm';
}

export class PatientTomographiesController {
    constructor(private readonly tomographiesService: PatientTomographiesService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const query = getValidatedQuery<PatientTomographiesListQuery>(req);
        const result = await this.tomographiesService.list(id, req.user.id, query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, tomographyId } = getValidatedParams<PatientTomographyParams>(req);
        const tomography = await this.tomographiesService.show(id, tomographyId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ tomography });
    };

    instanceFile = async (req: Request, res: Response): Promise<void> => {
        const { id, tomographyId, instanceId } = getValidatedParams<PatientTomographyInstanceParams>(req);
        const content = await this.tomographiesService.getInstanceFile(id, tomographyId, instanceId, req.user.id);

        res.setHeader('Content-Type', content.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Content-Disposition', `inline; filename="${sanitizeHeaderFilename(content.originalFilename)}"`);
        if (Number.isFinite(content.sizeBytes) && content.sizeBytes >= 0) {
            res.setHeader('Content-Length', String(content.sizeBytes));
        }

        try {
            await pipeline(content.stream, res);
        } catch (error) {
            if (isPrematureCloseError(error) || res.destroyed) {
                return;
            }
            if (!res.headersSent) {
                throw error;
            }
            logger.error({ err: error, instanceId }, '[Tomographies] Falha durante o streaming de instância DICOM.');
            Sentry.captureException(error, {
                tags: { component: 'tomographies', action: 'stream-instance' },
                extra: { instanceId },
            });
            res.destroy();
        }
    };

    createImport = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const payload = req.body as CreatePatientTomographyImportDTO;
        const result = await this.tomographiesService.createImport(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    putImportContent = async (req: Request, res: Response): Promise<Response> => {
        const { id, importId } = getValidatedParams<PatientTomographyImportParams>(req);
        const contentLengthHeader = typeof req.headers['content-length'] === 'string' ? req.headers['content-length'] : undefined;
        if (req.readableEnded) {
            throw new AppError('O corpo da requisição já foi consumido antes do envio do arquivo.', 400, 'TOMOGRAPHY_UPLOAD_EMPTY');
        }
        req.setTimeout(0);
        await this.tomographiesService.putImportContent({
            patientId: id,
            importId,
            actorId: req.user.id,
            stream: req,
            contentLengthHeader,
        });
        return res.status(204).send();
    };

    completeImport = async (req: Request, res: Response): Promise<Response> => {
        const { id, importId } = getValidatedParams<PatientTomographyImportParams>(req);
        const importView = await this.tomographiesService.completeImport(id, importId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ import: importView });
    };

    listImports = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const query = getValidatedQuery<PatientTomographyImportsListQuery>(req);
        const imports = await this.tomographiesService.listImports(id, req.user.id, query.active);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ imports });
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, tomographyId } = getValidatedParams<PatientTomographyParams>(req);
        const payload = req.body as UpdatePatientTomographyDTO;
        const tomography = await this.tomographiesService.updateTitle(id, tomographyId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ tomography });
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, tomographyId } = getValidatedParams<PatientTomographyParams>(req);
        await this.tomographiesService.delete(id, tomographyId, req.user.id);
        return res.status(204).send();
    };

    saveAnnotations = async (req: Request, res: Response): Promise<Response> => {
        const { id, tomographyId } = getValidatedParams<PatientTomographyParams>(req);
        const payload = req.body as UpdatePatientTomographyAnnotationsDTO;
        const annotations = await this.tomographiesService.saveAnnotations(id, tomographyId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ annotations });
    };
}
