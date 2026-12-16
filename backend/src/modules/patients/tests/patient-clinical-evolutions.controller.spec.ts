import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientClinicalEvolutionsController } from '../patient-clinical-evolutions.controller';
import { PatientClinicalEvolutionsService } from '../patient-clinical-evolutions.service';

describe('[UNIT TEST]: Módulo de Pacientes - Evoluções Clínicas (Controller)', () => {
    let controller: PatientClinicalEvolutionsController;
    let mockService: {
        listAvailableDepartments: ReturnType<typeof vi.fn>;
        listByPatient: ReturnType<typeof vi.fn>;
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
            listAvailableDepartments: vi.fn(),
            listByPatient: vi.fn(),
            show: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        };
        controller = new PatientClinicalEvolutionsController(mockService as unknown as PatientClinicalEvolutionsService);
        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis(),
        };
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
            meta: { limit: 20, hasMore: false, nextCursor: null, visibilityScope: 'own' },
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
});
