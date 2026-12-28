import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientClinicalEvolutionsController } from '../clinical-evolutions/patient-clinical-evolutions.controller';
import { PatientClinicalEvolutionsService } from '../clinical-evolutions/patient-clinical-evolutions.service';
import { ClinicalEvolutionTextImprovementService } from '../clinical-evolutions/clinical-evolution-text-improvement.service';

describe('[UNIT TEST]: Módulo de Pacientes - Evoluções Clínicas (Controller)', () => {
    let controller: PatientClinicalEvolutionsController;
    let mockTextImprovementService: {
        improveText: ReturnType<typeof vi.fn>;
        getImprovementLimit: ReturnType<typeof vi.fn>;
    };
    let mockService: {
        createGrant: ReturnType<typeof vi.fn>;
        listGrants: ReturnType<typeof vi.fn>;
        revokeGrant: ReturnType<typeof vi.fn>;
        listAvailableDepartments: ReturnType<typeof vi.fn>;
        listByPatient: ReturnType<typeof vi.fn>;
        getAttendanceStatus: ReturnType<typeof vi.fn>;
        show: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
    };
    let mockRes: {
        setHeader: ReturnType<typeof vi.fn>;
        status: ReturnType<typeof vi.fn>;
        json: ReturnType<typeof vi.fn>;
        send: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
        mockService = {
            createGrant: vi.fn(),
            listGrants: vi.fn(),
            revokeGrant: vi.fn(),
            listAvailableDepartments: vi.fn(),
            listByPatient: vi.fn(),
            getAttendanceStatus: vi.fn(),
            show: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        };
        mockTextImprovementService = {
            improveText: vi.fn(),
            getImprovementLimit: vi.fn(),
        };
        controller = new PatientClinicalEvolutionsController(
            mockService as unknown as PatientClinicalEvolutionsService,
            mockTextImprovementService as unknown as ClinicalEvolutionTextImprovementService,
        );
        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis(),
        };
    });

    it('createGrant: deve delegar payload com actorId, definir Cache-Control: no-store e retornar 201', async () => {
        const grant = { id: 'grant-1', scopeType: 'global', targetType: 'author' };
        const body = {
            granteeUserId: 'user-2',
            patientId: null,
            targetType: 'author',
            targetAuthorId: 'user-1',
            targetDepartmentId: null,
            expiresAt: null,
            reason: 'Interconsulta',
        };
        mockService.createGrant.mockResolvedValue(grant);
        const req = { body, user: { id: 'admin-1' } } as unknown as Request;

        await controller.createGrant(req, mockRes as unknown as Response);

        expect(mockService.createGrant).toHaveBeenCalledWith(body, 'admin-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(201);
        expect(mockRes.json).toHaveBeenCalledWith({ grant });
    });

    it('listGrants: deve delegar query e actorId, definir Cache-Control: no-store e retornar 200', async () => {
        const grants = [{ id: 'grant-1' }];
        mockService.listGrants.mockResolvedValue(grants);
        const query = { granteeUserId: 'user-2', includeExpired: false };
        const req = { query, user: { id: 'admin-1' } } as unknown as Request;

        await controller.listGrants(req, mockRes as unknown as Response);

        expect(mockService.listGrants).toHaveBeenCalledWith(query, 'admin-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ grants });
    });

    it('revokeGrant: deve delegar grantId e actorId e retornar 204', async () => {
        mockService.revokeGrant.mockResolvedValue(undefined);
        const req = { params: { grantId: 'grant-1' }, user: { id: 'admin-1' } } as unknown as Request;

        await controller.revokeGrant(req, mockRes as unknown as Response);

        expect(mockService.revokeGrant).toHaveBeenCalledWith('grant-1', 'admin-1');
        expect(mockRes.status).toHaveBeenCalledWith(204);
        expect(mockRes.send).toHaveBeenCalledOnce();
    });

    it('listDepartments: deve delegar com req.user.id, definir Cache-Control: no-store e retornar 200', async () => {
        const departments = [{ id: 'dept-1', name: 'Cardiologia' }];
        mockService.listAvailableDepartments.mockResolvedValue(departments);
        const req = { user: { id: 'actor-1' } } as unknown as Request;

        await controller.listDepartments(req, mockRes as unknown as Response);

        expect(mockService.listAvailableDepartments).toHaveBeenCalledWith('actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ departments });
    });

    it('list: deve repassar filtros e cursor, definir Cache-Control: no-store e retornar 200', async () => {
        const listResult = {
            evolutions: [],
            meta: { limit: 20, hasMore: false, nextCursor: null, visibilityScope: 'own', hasActiveGrants: false },
        };
        mockService.listByPatient.mockResolvedValue(listResult);
        const startDate = new Date('2026-12-01T00:00:00.000Z');
        const req = {
            params: { id: 'patient-1' },
            user: { id: 'actor-1' },
            query: {
                limit: 20,
                cursor: 'cursor-abc',
                consultationType: 'consultation',
                departmentId: 'dept-1',
                onlyMine: true,
                search: 'cefaleia',
                startDate,
            },
        } as unknown as Request;

        await controller.list(req, mockRes as unknown as Response);

        expect(mockService.listByPatient).toHaveBeenCalledWith(
            'patient-1',
            'actor-1',
            20,
            {
                consultationType: 'consultation',
                departmentId: 'dept-1',
                onlyMine: true,
                search: 'cefaleia',
                startDate,
                endDate: undefined,
            },
            'cursor-abc',
        );
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(listResult);
    });

    it('show: deve delegar com patientId, evolutionId e actorId, definir no-store e retornar 200', async () => {
        const evolution = { id: 'ev-1', patientId: 'patient-1' };
        mockService.show.mockResolvedValue(evolution);
        const req = {
            params: { id: 'patient-1', evolutionId: 'ev-1' },
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.show(req, mockRes as unknown as Response);

        expect(mockService.show).toHaveBeenCalledWith('patient-1', 'ev-1', 'actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ evolution });
    });

    it('create: deve delegar payload com patientId e actorId, definir no-store e retornar 201', async () => {
        const created = { id: 'ev-new', patientId: 'patient-1' };
        const body = { subjective: 'Relato', assessment: 'Avaliação', plan: 'Conduta' };
        mockService.create.mockResolvedValue(created);
        const req = {
            params: { id: 'patient-1' },
            body,
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.create(req, mockRes as unknown as Response);

        expect(mockService.create).toHaveBeenCalledWith('patient-1', body, 'actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(201);
        expect(mockRes.json).toHaveBeenCalledWith({ evolution: created });
    });

    it('update: deve delegar com patientId, evolutionId, payload e actorId, definir no-store e retornar 200', async () => {
        const updated = { id: 'ev-1', patientId: 'patient-1', plan: 'Plano atualizado' };
        const body = { expectedUpdatedAt: new Date(), plan: 'Plano atualizado' };
        mockService.update.mockResolvedValue(updated);
        const req = {
            params: { id: 'patient-1', evolutionId: 'ev-1' },
            body,
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.update(req, mockRes as unknown as Response);

        expect(mockService.update).toHaveBeenCalledWith('patient-1', 'ev-1', body, 'actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ evolution: updated });
    });

    it('attendanceStatus: deve delegar patientId e actorId, definir no-store e retornar 200', async () => {
        const status = { isInProgress: false, canCreateOutsideAttendance: true, canCreateNow: true };
        mockService.getAttendanceStatus.mockResolvedValue(status);
        const req = {
            params: { id: 'patient-1' },
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.attendanceStatus(req, mockRes as unknown as Response);

        expect(mockService.getAttendanceStatus).toHaveBeenCalledWith('patient-1', 'actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(status);
    });

    it('delete: deve delegar exclusão e retornar 204 sem corpo', async () => {
        mockService.delete.mockResolvedValue(undefined);
        const req = {
            params: { id: 'patient-1', evolutionId: 'ev-1' },
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.delete(req, mockRes as unknown as Response);

        expect(mockService.delete).toHaveBeenCalledWith('patient-1', 'ev-1', 'actor-1');
        expect(mockRes.status).toHaveBeenCalledWith(204);
        expect(mockRes.send).toHaveBeenCalledOnce();
    });

    it('improveText: deve delegar patientId, payload e actorId, definir no-store e retornar 200', async () => {
        const result = { improvedText: 'Paciente relata cefaleia há três dias.' };
        const body = { field: 'subjective', text: 'dor de cabeça há três dias' };
        mockTextImprovementService.improveText.mockResolvedValue(result);
        const req = {
            params: { id: 'patient-1' },
            body,
            user: { id: 'actor-1' },
        } as unknown as Request;

        await controller.improveText(req, mockRes as unknown as Response);

        expect(mockTextImprovementService.improveText).toHaveBeenCalledWith(
            'patient-1',
            body,
            'actor-1',
        );
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(result);
    });

    it('getImprovementLimit: deve consultar o limite do usuário autenticado, definir no-store e retornar 200', async () => {
        const limit = {
            limit: 30,
            windowSeconds: 900,
            used: 3,
            remaining: 27,
            resetAt: '2026-12-27T21:45:00.000Z',
        };
        mockTextImprovementService.getImprovementLimit.mockResolvedValue(limit);
        const req = { user: { id: 'actor-1' } } as unknown as Request;

        await controller.getImprovementLimit(req, mockRes as unknown as Response);

        expect(mockTextImprovementService.getImprovementLimit).toHaveBeenCalledWith('actor-1');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(limit);
    });

    it('improveText e getImprovementLimit retornam 503 quando o serviço de IA não foi injetado', async () => {
        const controllerWithoutAi = new PatientClinicalEvolutionsController(
            mockService as unknown as PatientClinicalEvolutionsService,
        );
        const req = { params: { id: 'patient-1' }, user: { id: 'actor-1' } } as unknown as Request;

        await expect(
            controllerWithoutAi.improveText(req, mockRes as unknown as Response),
        ).rejects.toMatchObject({ statusCode: 503, code: 'AI_NOT_CONFIGURED' });
        await expect(
            controllerWithoutAi.getImprovementLimit(req, mockRes as unknown as Response),
        ).rejects.toMatchObject({ statusCode: 503, code: 'AI_LIMIT_UNAVAILABLE' });
    });
});
