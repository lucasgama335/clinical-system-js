import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PATIENT_UUID = '11111111-1111-4111-8111-111111111111';
const EVOLUTION_UUID = '22222222-2222-4222-8222-222222222222';
const GRANT_UUID = '33333333-3333-4333-8333-333333333333';
const USER_UUID_B = '44444444-4444-4444-8444-444444444444';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        fatal: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    init: vi.fn(),
    captureException: vi.fn(),
}));

vi.mock('@/common/infra/redis-client.provider', () => ({
    redisClient: {
        ping: vi.fn().mockResolvedValue('PONG'),
        call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        get: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        mget: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        set: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        del: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        eval: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
    },
}));

const authState = vi.hoisted(() => ({
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    permissions: [] as string[],
}));

const controllerMocks = vi.hoisted(() => ({
    patients: {
        access: vi.fn((_req, res) => res.status(200).json({ canAccess: true, visibilityScope: 'all', hasActiveGrants: false, hasLinkedPatients: true })),
        communicationConsentPolicy: vi.fn((_req, res) => res.status(200).json({ policy: { version: '1.0', title: 'Termo', summary: '', content: '', effectiveAt: '2026-12-21' } })),
        list: vi.fn((_req, res) => res.status(200).json({ patients: [], meta: {} })),
        show: vi.fn((_req, res) => res.status(200).json({ patient: { id: 'ok' } })),
        create: vi.fn((_req, res) => res.status(201).json({ patient: { id: 'created' } })),
        update: vi.fn((_req, res) => res.status(200).json({ patient: { id: 'updated' } })),
        setAvatar: vi.fn((_req, res) => res.status(200).json({ patient: { id: 'updated', avatarUrl: '/api/uploads/avatar/content' } })),
        removeAvatar: vi.fn((_req, res) => res.status(200).json({ patient: { id: 'updated', avatarUrl: null } })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    accessGrants: {
        list: vi.fn((_req, res) => res.status(200).json({ grants: [] })),
        create: vi.fn((_req, res) => res.status(201).json({ grant: {} })),
        revoke: vi.fn((_req, res) => res.status(204).send()),
    },
    timeline: {
        list: vi.fn((_req, res) => res.status(200).json({ events: [], meta: {} })),
    },
    clinicalProfile: {
        show: vi.fn((_req, res) => res.status(200).json({ clinicalProfile: null })),
        upsert: vi.fn((_req, res) => res.status(200).json({ clinicalProfile: {} })),
    },
    evolutions: {
        listDepartments: vi.fn((_req, res) => res.status(200).json({ departments: [] })),
        listGrants: vi.fn((_req, res) => res.status(200).json({ grants: [] })),
        createGrant: vi.fn((_req, res) => res.status(201).json({ grant: {} })),
        revokeGrant: vi.fn((_req, res) => res.status(204).send()),
        list: vi.fn((_req, res) => res.status(200).json({ evolutions: [], meta: {} })),
        listAuthors: vi.fn((_req, res) => res.status(200).json({ authors: [] })),
        getImprovementLimit: vi.fn((_req, res) => res.status(200).json({ limit: 30, windowSeconds: 900, used: 0, remaining: 30, resetAt: null })),
        improveText: vi.fn((_req, res) => res.status(200).json({ improvedText: 'texto melhorado' })),
        printByAuthor: vi.fn((_req, res) => res.status(200).json({ author: null, evolutions: [] })),
        attendanceStatus: vi.fn((_req, res) => res.status(200).json({ isInProgress: true, canCreateOutsideAttendance: false, canCreateNow: true })),
        printOne: vi.fn((_req, res) => res.status(200).json({ evolution: {} })),
        show: vi.fn((_req, res) => res.status(200).json({ evolution: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ evolution: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ evolution: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    prescriptionMedications: {
        list: vi.fn((_req, res) => res.status(200).json({ medications: [], meta: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ medication: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ medication: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    documents: {
        list: vi.fn((_req, res) => res.status(200).json({ documents: [], meta: {} })),
        printOne: vi.fn((_req, res) => res.status(200).json({ document: {} })),
        show: vi.fn((_req, res) => res.status(200).json({ document: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ document: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ document: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    documentSignatures: {
        createForDocument: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        uploadForDocument: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        getForDocument: vi.fn((_req, res) => res.status(200).json({ signature: null })),
        resendForDocument: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        syncForDocument: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        cancelForDocument: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        createForEvolution: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        uploadForEvolution: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        getForEvolution: vi.fn((_req, res) => res.status(200).json({ signature: null })),
        resendForEvolution: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        syncForEvolution: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        cancelForEvolution: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        createForBudgetContract: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        uploadForBudgetContract: vi.fn((_req, res) => res.status(201).json({ signature: {} })),
        getForBudgetContract: vi.fn((_req, res) => res.status(200).json({ signature: null })),
        resendForBudgetContract: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        syncForBudgetContract: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
        cancelForBudgetContract: vi.fn((_req, res) => res.status(200).json({ signature: {} })),
    },
    odontogram: {
        list: vi.fn((_req, res) => res.status(200).json({ odontograms: [] })),
        show: vi.fn((_req, res) => res.status(200).json({ odontogram: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ odontogram: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ odontogram: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    anthropometry: {
        list: vi.fn((_req, res) => res.status(200).json({ assessments: [] })),
        show: vi.fn((_req, res) => res.status(200).json({ assessment: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ assessment: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ assessment: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    files: {
        list: vi.fn((_req, res) => res.status(200).json({ files: [], meta: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ file: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    tomographies: {
        list: vi.fn((_req, res) => res.status(200).json({ tomographies: [], meta: {} })),
        show: vi.fn((_req, res) => res.status(200).json({ tomography: {} })),
        instanceFile: vi.fn((_req, res) => res.status(200).send(Buffer.from(''))),
        createImport: vi.fn((_req, res) => res.status(201).json({ import: {}, target: {} })),
        putImportContent: vi.fn((_req, res) => res.status(204).send()),
        completeImport: vi.fn((_req, res) => res.status(200).json({ import: {} })),
        listImports: vi.fn((_req, res) => res.status(200).json({ imports: [] })),
        update: vi.fn((_req, res) => res.status(200).json({ tomography: {} })),
        saveAnnotations: vi.fn((_req, res) => res.status(200).json({ annotations: [] })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
    budgets: {
        list: vi.fn((_req, res) => res.status(200).json({ budgets: [] })),
        show: vi.fn((_req, res) => res.status(200).json({ budget: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ budget: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ budget: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
        duplicate: vi.fn((_req, res) => res.status(201).json({ budget: {} })),
        approve: vi.fn((_req, res) => res.status(200).json({ budget: {} })),
        sendToDentalFollowup: vi.fn((_req, res) =>
            res.status(200).json({ budget: {}, createdCount: 1, existingCount: 0, approvedNow: true }),
        ),
        reject: vi.fn((_req, res) => res.status(200).json({ budget: {} })),
        restore: vi.fn((_req, res) => res.status(200).json({ budget: {} })),
        getContract: vi.fn((_req, res) => res.status(200).json({ contract: null })),
        saveContract: vi.fn((_req, res) => res.status(200).json({ contract: {} })),
    },
    budgetContractTemplates: {
        list: vi.fn((_req, res) => res.status(200).json({ templates: [], meta: {} })),
        show: vi.fn((_req, res) => res.status(200).json({ template: {} })),
        create: vi.fn((_req, res) => res.status(201).json({ template: {} })),
        update: vi.fn((_req, res) => res.status(200).json({ template: {} })),
        delete: vi.fn((_req, res) => res.status(204).send()),
    },
}));

vi.mock('../budgets/patient-budgets.composition', () => ({
    patientBudgetsController: controllerMocks.budgets,
    budgetContractTemplatesController: controllerMocks.budgetContractTemplates,
}));

vi.mock('../prescription-medications/prescription-medications.composition', () => ({
    prescriptionMedicationsController: controllerMocks.prescriptionMedications,
}));

vi.mock('@/common/composition-root', async () => {
    const { createRateLimiterFactory } = await import('@/common/http/middlewares/rate-limiter.middleware');
    const { redisClient } = await import('@/common/infra/redis-client.provider');
    const { AppError } = await import('@/common/exceptions/AppError');

    const checkPermissions = (mode: 'all' | 'any', required: string[]) => {
        return (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
            const perms = authState.permissions;
            if (perms.includes('*')) {
                return next();
            }
            const allowed = mode === 'all' ? required.every((p) => perms.includes(p)) : required.some((p) => perms.includes(p));
            if (!allowed) {
                return next(new AppError('Acesso negado.', 403));
            }
            return next();
        };
    };

    return {
        createRateLimiter: createRateLimiterFactory(redisClient),
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
    };
});

vi.mock('@/modules/document-signatures/document-signatures.composition', () => ({
    documentSignaturesController: controllerMocks.documentSignatures,
    documentSignatureService: {},
}));

vi.mock('../patients.composition', () => ({
    patientsController: controllerMocks.patients,
    patientAccessGrantsController: controllerMocks.accessGrants,
    patientTimelineController: controllerMocks.timeline,
    patientClinicalProfileController: controllerMocks.clinicalProfile,
    patientClinicalEvolutionsController: controllerMocks.evolutions,
    patientDocumentsController: controllerMocks.documents,
    documentSignaturesController: controllerMocks.documentSignatures,
    patientOdontogramController: controllerMocks.odontogram,
    patientAnthropometryController: controllerMocks.anthropometry,
    patientFilesController: controllerMocks.files,
    patientTomographiesController: controllerMocks.tomographies,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { patientsRoutes } from '../patients.routes';

describe('[INTEGRATION TEST]: Patients Routes - Ordenação de Rotas, RBAC, Validação Zod e Rate Limit', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.use('/api/patients', (req, _res, next) => {
            const headerUserId = req.headers['x-test-user-id'];
            req.user = {
                id: typeof headerUserId === 'string' && headerUserId ? headerUserId : authState.actorId,
                roleId: null,
            } as express.Request['user'];
            next();
        });
        app.use('/api/patients', patientsRoutes);
        app.use(errorHandler);
        server = app.listen(0);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => {
            server.close(() => resolve());
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        authState.actorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        authState.permissions = [];
    });

    it('ORDENAÇÃO DE ROTAS: /access, /access-grants, /evolutions/departments, /evolutions/grants e /evolutions/attendance-status não devem ser capturadas por rotas parametrizadas', async () => {
        authState.permissions = ['patients:show', 'patients:grants-manage', 'clinical-evolutions:grants-manage', 'clinical-evolutions:create'];

        const accessRes = await request(server).get('/api/patients/access');
        expect(accessRes.status).toBe(200);
        expect(controllerMocks.patients.access).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();

        const accessGrantsRes = await request(server).get('/api/patients/access-grants');
        expect(accessGrantsRes.status).toBe(200);
        expect(controllerMocks.accessGrants.list).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();

        const deptRes = await request(server).get('/api/patients/evolutions/departments');
        expect(deptRes.status).toBe(200);
        expect(controllerMocks.evolutions.listDepartments).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();

        const grantsRes = await request(server).get('/api/patients/evolutions/grants');
        expect(grantsRes.status).toBe(200);
        expect(controllerMocks.evolutions.listGrants).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();

        const attendanceRes = await request(server).get(`/api/patients/${PATIENT_UUID}/evolutions/attendance-status`);
        expect(attendanceRes.status).toBe(200);
        expect(controllerMocks.evolutions.attendanceStatus).toHaveBeenCalledOnce();
        expect(controllerMocks.evolutions.show).not.toHaveBeenCalled();
    });

    it('RBAC modelos de contrato: exige permissões específicas e impede captura pela rota /:id', async () => {
        const templateBody = {
            name: 'Modelo',
            title: 'Contrato',
            content: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato' }] }],
            },
        };
        authState.permissions = [];
        expect((await request(server).get('/api/patients/budget-contract-templates')).status).toBe(403);
        expect((await request(server).post('/api/patients/budget-contract-templates').send(templateBody)).status).toBe(403);

        authState.permissions = ['budget-contract-templates:show'];
        expect((await request(server).get('/api/patients/budget-contract-templates')).status).toBe(200);
        expect(
            (await request(server).get(`/api/patients/budget-contract-templates/${GRANT_UUID}`)).status,
        ).toBe(200);
        expect((await request(server).post('/api/patients/budget-contract-templates').send(templateBody)).status).toBe(403);
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();

        authState.permissions = ['budget-contract-templates:manage'];
        expect(
            (await request(server).post('/api/patients/budget-contract-templates').send(templateBody)).status,
        ).toBe(201);
        expect(
            (await request(server).put(`/api/patients/budget-contract-templates/${GRANT_UUID}`).send({ title: 'Novo' })).status,
        ).toBe(200);
        expect(
            (await request(server).delete(`/api/patients/budget-contract-templates/${GRANT_UUID}`)).status,
        ).toBe(204);
    });

    it('RBAC medicamentos salvos: exige medical-records:show para listar e show+update para salvar/atualizar/excluir', async () => {
        const body = {
            medication: 'Dipirona sódica',
            dosage: '500 mg',
            frequency: '1 cp de 6/6h',
            duration: '5 dias',
        };
        authState.permissions = [];
        expect((await request(server).get('/api/patients/prescription-medications')).status).toBe(403);
        expect((await request(server).post('/api/patients/prescription-medications').send(body)).status).toBe(403);

        authState.permissions = ['medical-records:show'];
        expect((await request(server).get('/api/patients/prescription-medications')).status).toBe(200);
        expect(
            (await request(server).post('/api/patients/prescription-medications').send(body)).status,
        ).toBe(403);
        expect(
            (await request(server).put(`/api/patients/prescription-medications/${GRANT_UUID}`).send({ duration: '7 dias' })).status,
        ).toBe(403);
        expect(
            (await request(server).delete(`/api/patients/prescription-medications/${GRANT_UUID}`)).status,
        ).toBe(403);

        authState.permissions = ['medical-records:show', 'medical-records:update'];
        expect(
            (await request(server).post('/api/patients/prescription-medications').send(body)).status,
        ).toBe(201);
        expect(
            (await request(server).put(`/api/patients/prescription-medications/${GRANT_UUID}`).send({ duration: '7 dias' })).status,
        ).toBe(200);
        expect(
            (await request(server).delete(`/api/patients/prescription-medications/${GRANT_UUID}`)).status,
        ).toBe(204);
        expect((await request(server).get('/api/patients/prescription-medications?limit=101')).status).toBe(400);
        expect(
            (await request(server).post('/api/patients/prescription-medications').send({ medication: 'A' })).status,
        ).toBe(400);
        expect(
            (await request(server).put('/api/patients/prescription-medications/nao-uuid').send({ duration: '7 dias' })).status,
        ).toBe(400);
        expect(
            (await request(server).put(`/api/patients/prescription-medications/${GRANT_UUID}`).send({})).status,
        ).toBe(400);
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();
    });

    it('RBAC envio de orçamento ao FollowUp: exige acesso a orçamentos e dental-followups:manage', async () => {
        const url = `/api/patients/${PATIENT_UUID}/budgets/${GRANT_UUID}/dental-followup`;

        authState.permissions = ['budgets:manage'];
        expect((await request(server).post(url)).status).toBe(403);
        expect(controllerMocks.budgets.sendToDentalFollowup).not.toHaveBeenCalled();

        authState.permissions = ['dental-followups:manage'];
        expect((await request(server).post(url)).status).toBe(403);

        authState.permissions = ['budgets:manage', 'dental-followups:manage'];
        expect((await request(server).post(url)).status).toBe(200);
        expect(controllerMocks.budgets.sendToDentalFollowup).toHaveBeenCalledOnce();
        expect(controllerMocks.budgets.sendToDentalFollowup.mock.calls[0]?.[0]?.params).toEqual({
            id: PATIENT_UUID,
            budgetId: GRANT_UUID,
        });

        expect((await request(server).post('/api/patients/nao-uuid/budgets/nao-uuid/dental-followup')).status).toBe(400);
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();
    });

    it('RBAC Access Grants & Attendance Status: deve exigir patients:grants-manage em /access-grants e clinical-evolutions:create em /attendance-status', async () => {
        authState.permissions = ['patients:show'];

        expect((await request(server).get('/api/patients/access-grants')).status).toBe(403);
        expect((await request(server).post('/api/patients/access-grants').send({ granteeUserId: USER_UUID_B, patientId: PATIENT_UUID })).status).toBe(403);
        expect((await request(server).delete(`/api/patients/access-grants/${GRANT_UUID}`)).status).toBe(403);
        expect((await request(server).get(`/api/patients/${PATIENT_UUID}/evolutions/attendance-status`)).status).toBe(403);

        authState.permissions = ['patients:grants-manage'];
        expect((await request(server).post('/api/patients/access-grants').send({ granteeUserId: USER_UUID_B, patientId: PATIENT_UUID })).status).toBe(201);
        expect((await request(server).delete(`/api/patients/access-grants/${GRANT_UUID}`)).status).toBe(204);
    });

    it('RBAC PATCH /:id: deve exigir patients:update', async () => {
        authState.permissions = ['patients:show'];
        const deniedRes = await request(server).patch(`/api/patients/${PATIENT_UUID}`).send({ city: 'Aracaju' });
        expect(deniedRes.status).toBe(403);
        expect(controllerMocks.patients.update).not.toHaveBeenCalled();

        authState.permissions = ['patients:update'];
        const allowedRes = await request(server).patch(`/api/patients/${PATIENT_UUID}`).send({ city: 'Aracaju' });
        expect(allowedRes.status).toBe(200);
        expect(controllerMocks.patients.update).toHaveBeenCalledOnce();
    });

    it('RBAC /avatar: PUT e DELETE /:id/avatar exigem patients:update e validam params/body com Zod', async () => {
        const uploadId = '99999999-9999-4999-8999-999999999999';

        authState.permissions = ['patients:show'];
        expect((await request(server).put(`/api/patients/${PATIENT_UUID}/avatar`).send({ uploadId })).status).toBe(403);
        expect((await request(server).delete(`/api/patients/${PATIENT_UUID}/avatar`)).status).toBe(403);
        expect(controllerMocks.patients.setAvatar).not.toHaveBeenCalled();
        expect(controllerMocks.patients.removeAvatar).not.toHaveBeenCalled();

        authState.permissions = ['patients:update'];
        expect((await request(server).put('/api/patients/nao-uuid/avatar').send({ uploadId })).status).toBe(400);
        expect((await request(server).put(`/api/patients/${PATIENT_UUID}/avatar`).send({ uploadId: 'invalido' })).status).toBe(400);
        expect((await request(server).put(`/api/patients/${PATIENT_UUID}/avatar`).send({ uploadId, extra: true })).status).toBe(400);
        expect((await request(server).delete('/api/patients/nao-uuid/avatar')).status).toBe(400);
        expect(controllerMocks.patients.setAvatar).not.toHaveBeenCalled();
        expect(controllerMocks.patients.removeAvatar).not.toHaveBeenCalled();

        expect((await request(server).put(`/api/patients/${PATIENT_UUID}/avatar`).send({ uploadId })).status).toBe(200);
        expect(controllerMocks.patients.setAvatar).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.setAvatar.mock.calls[0]?.[0]?.params).toEqual({ id: PATIENT_UUID });
        expect(controllerMocks.patients.setAvatar.mock.calls[0]?.[0]?.body).toEqual({ uploadId });

        expect((await request(server).delete(`/api/patients/${PATIENT_UUID}/avatar`)).status).toBe(200);
        expect(controllerMocks.patients.removeAvatar).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.removeAvatar.mock.calls[0]?.[0]?.params).toEqual({ id: PATIENT_UUID });
    });

    it('RBAC Evoluções & Concessões: usuário apenas com patients:show pode consultar evoluções/departamentos para uso de concessões de leitura', async () => {
        authState.permissions = ['patients:show'];

        expect((await request(server).get('/api/patients/evolutions/departments')).status).toBe(200);
        expect((await request(server).get(`/api/patients/${PATIENT_UUID}/evolutions`)).status).toBe(200);
        expect((await request(server).get(`/api/patients/${PATIENT_UUID}/evolutions/${EVOLUTION_UUID}`)).status).toBe(200);

        // Escrita continua bloqueada para apenas patients:show
        expect(
            (await request(server).post('/api/patients/evolutions/grants').send({ granteeUserId: USER_UUID_B, targetType: 'author', targetAuthorId: PATIENT_UUID })).status,
        ).toBe(403);
        expect((await request(server).delete(`/api/patients/evolutions/grants/${GRANT_UUID}`)).status).toBe(403);
        expect((await request(server).patch(`/api/patients/${PATIENT_UUID}/evolutions/${EVOLUTION_UUID}`).send({ plan: 'Novo' })).status).toBe(403);
        expect((await request(server).delete(`/api/patients/${PATIENT_UUID}/evolutions/${EVOLUTION_UUID}`)).status).toBe(403);

        // grants-manage libera endpoints de concessão
        authState.permissions = ['clinical-evolutions:grants-manage'];
        expect(
            (await request(server).post('/api/patients/evolutions/grants').send({ granteeUserId: USER_UUID_B, targetType: 'author', targetAuthorId: PATIENT_UUID })).status,
        ).toBe(201);
        expect((await request(server).delete(`/api/patients/evolutions/grants/${GRANT_UUID}`)).status).toBe(204);

        // PATCH / DELETE de evolução exigem patients:show + permissão específica
        authState.permissions = ['patients:show', 'clinical-evolutions:update'];
        expect(
            (
                await request(server)
                    .patch(`/api/patients/${PATIENT_UUID}/evolutions/${EVOLUTION_UUID}`)
                    .send({ expectedUpdatedAt: '2026-12-16T10:00:00.000Z', plan: 'Plano terapêutico atualizado com segurança.' })
            ).status,
        ).toBe(200);

        authState.permissions = ['patients:show', 'clinical-evolutions:delete-all'];
        expect((await request(server).delete(`/api/patients/${PATIENT_UUID}/evolutions/${EVOLUTION_UUID}`)).status).toBe(204);
    });

    it('VALIDAÇÃO ZOD: deve barrar UUIDs inválidos, intervalo de datas invertido, expectedUpdatedAt nulo e limit fora da faixa com HTTP 400', async () => {
        authState.permissions = ['patients:show', 'patients:update', 'clinical-evolutions:grants-manage'];

        expect((await request(server).get('/api/patients/nao-uuid')).status).toBe(400);
        expect((await request(server).get(`/api/patients/${PATIENT_UUID}/evolutions/nao-uuid`)).status).toBe(400);
        expect((await request(server).delete('/api/patients/evolutions/grants/nao-uuid')).status).toBe(400);
        expect((await request(server).get('/api/patients?startDate=2026-12-20&endDate=2026-12-01')).status).toBe(400);
        expect((await request(server).patch(`/api/patients/${PATIENT_UUID}`).send({ expectedUpdatedAt: null, city: 'Aracaju' })).status).toBe(400);
        expect((await request(server).get('/api/patients/evolutions/grants?limit=999')).status).toBe(400);
    });

    it('IA EM EVOLUÇÕES: deve proteger os endpoints de IA por permissão, validar entrada e não capturar rotas estáticas como parâmetro', async () => {
        authState.permissions = ['patients:show'];
        expect((await request(server).get('/api/patients/evolutions/improve-text/limit')).status).toBe(403);
        expect(
            (
                await request(server)
                    .post(`/api/patients/${PATIENT_UUID}/evolutions/improve-text`)
                    .send({ field: 'subjective', text: 'Paciente relata dor.' })
            ).status,
        ).toBe(403);
        expect(controllerMocks.evolutions.getImprovementLimit).not.toHaveBeenCalled();
        expect(controllerMocks.evolutions.improveText).not.toHaveBeenCalled();

        authState.permissions = ['clinical-evolutions:update'];
        const limitRes = await request(server).get('/api/patients/evolutions/improve-text/limit');
        expect(limitRes.status).toBe(200);
        expect(limitRes.body).toEqual({
            limit: 30,
            windowSeconds: 900,
            used: 0,
            remaining: 30,
            resetAt: null,
        });
        expect(controllerMocks.evolutions.getImprovementLimit).toHaveBeenCalledOnce();
        expect(controllerMocks.patients.show).not.toHaveBeenCalled();
        expect(controllerMocks.evolutions.show).not.toHaveBeenCalled();

        const payload = { field: 'subjective', text: 'Paciente relata cefaleia há três dias.' };
        const improveRes = await request(server)
            .post(`/api/patients/${PATIENT_UUID}/evolutions/improve-text`)
            .send(payload);
        expect(improveRes.status).toBe(200);
        expect(improveRes.body).toEqual({ improvedText: 'texto melhorado' });
        expect(controllerMocks.evolutions.improveText).toHaveBeenCalledOnce();
        expect(controllerMocks.evolutions.improveText.mock.calls[0]?.[0]?.params).toEqual({ id: PATIENT_UUID });
        expect(controllerMocks.evolutions.improveText.mock.calls[0]?.[0]?.body).toEqual(payload);
        expect(controllerMocks.evolutions.create).not.toHaveBeenCalled();

        controllerMocks.evolutions.improveText.mockClear();
        const invalidRequests = [
            { url: '/api/patients/nao-uuid/evolutions/improve-text', body: payload },
            { url: `/api/patients/${PATIENT_UUID}/evolutions/improve-text`, body: { field: 'invalid', text: 'texto' } },
            { url: `/api/patients/${PATIENT_UUID}/evolutions/improve-text`, body: { field: 'subjective', text: '   ' } },
            { url: `/api/patients/${PATIENT_UUID}/evolutions/improve-text`, body: { field: 'plan', text: 'a'.repeat(5001) } },
            { url: `/api/patients/${PATIENT_UUID}/evolutions/improve-text`, body: { field: 'chiefComplaint', text: 'a'.repeat(201) } },
        ];
        for (const invalid of invalidRequests) {
            const response = await request(server).post(invalid.url).send(invalid.body);
            expect(response.status).toBe(400);
        }
        expect(controllerMocks.evolutions.improveText).not.toHaveBeenCalled();
    });

    it('RATE LIMIT (readDetailUser): GET /api/patients/:id deve limitar a 60 req/min por userId e retornar 429 na 61ª', async () => {
        authState.permissions = ['patients:show'];
        const rlUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

        for (let i = 0; i < 60; i++) {
            const res = await request(server).get(`/api/patients/${PATIENT_UUID}`).set('x-test-user-id', rlUserId);
            expect(res.status).toBe(200);
        }

        const blocked = await request(server).get(`/api/patients/${PATIENT_UUID}`).set('x-test-user-id', rlUserId);
        expect(blocked.status).toBe(429);
    });
});
