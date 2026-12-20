import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientsController } from '../registration/patients.controller';
import { PatientsService } from '../registration/patients.service';

describe('[UNIT TEST]: Módulo de Pacientes - Controller', () => {
    let mockPatientsService: {
        getAccessSummary: ReturnType<typeof vi.fn>;
        list: ReturnType<typeof vi.fn>;
        show: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        setAvatar: ReturnType<typeof vi.fn>;
        removeAvatar: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
    };
    let patientsController: PatientsController;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockPatientsService = {
            getAccessSummary: vi.fn(),
            list: vi.fn(),
            show: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            setAvatar: vi.fn(),
            removeAvatar: vi.fn(),
            delete: vi.fn(),
        };

        patientsController = new PatientsController(mockPatientsService as unknown as PatientsService);

        mockReq = {
            query: {},
            params: {},
            body: {},
            user: { id: 'actor-123' },
        };

        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis(),
        };
    });

    describe('[method]: #access', () => {
        it('deve retornar resumo de acesso ao módulo de pacientes com Cache-Control: no-store', async () => {
            const summary = { canAccess: true, visibilityScope: 'scoped', hasActiveGrants: false, hasLinkedPatients: true };
            mockPatientsService.getAccessSummary.mockResolvedValue(summary);

            await patientsController.access(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.getAccessSummary).toHaveBeenCalledWith('actor-123');
            expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(summary);
        });
    });

    describe('[method]: #list', () => {
        it('deve repassar paginação e filtros validados ao service e retornar 200', async () => {
            const startDate = new Date('2026-01-01T00:00:00.000Z');
            const endDate = new Date('2026-12-31T23:59:59.999Z');
            mockReq.query = {
                page: 2,
                limit: 15,
                search: 'Maria',
                coverageType: 'convenio',
                startDate,
                endDate,
            } as unknown as Request['query'];

            const fakeResponse = {
                patients: [],
                meta: { page: 2, limit: 15, total: 0, totalPages: 1 },
            };
            mockPatientsService.list.mockResolvedValue(fakeResponse);

            await patientsController.list(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.list).toHaveBeenCalledWith(
                2,
                15,
                {
                    search: 'Maria',
                    coverageType: 'convenio',
                    startDate,
                    endDate,
                },
                'actor-123',
            );
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeResponse);
        });
    });

    describe('[method]: #show', () => {
        it('deve repassar id e actorId ao service e retornar 200 com { patient }', async () => {
            mockReq.params = { id: 'patient-1' };
            const fakePatient = { id: 'patient-1', fullName: 'Maria Clara Souza' };
            mockPatientsService.show.mockResolvedValue(fakePatient);

            await patientsController.show(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.show).toHaveBeenCalledWith('patient-1', 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ patient: fakePatient });
        });
    });

    describe('[method]: #create', () => {
        it('deve repassar body e actorId ao service e retornar 201 com { patient }', async () => {
            mockReq.body = { fullName: 'Maria Clara Souza', cpf: '52998224725' };
            const fakeCreated = { id: 'patient-new', ...mockReq.body };
            mockPatientsService.create.mockResolvedValue(fakeCreated);

            await patientsController.create(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.create).toHaveBeenCalledWith(mockReq.body, 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(201);
            expect(mockRes.json).toHaveBeenCalledWith({ patient: fakeCreated });
        });
    });

    describe('[method]: #update', () => {
        it('deve repassar id, body e actorId ao service e retornar 200 com { patient }', async () => {
            mockReq.params = { id: 'patient-1' };
            mockReq.body = { city: 'Estância' };
            const fakeUpdated = { id: 'patient-1', city: 'Estância' };
            mockPatientsService.update.mockResolvedValue(fakeUpdated);

            await patientsController.update(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.update).toHaveBeenCalledWith('patient-1', mockReq.body, 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ patient: fakeUpdated });
        });
    });

    describe('[method]: #setAvatar', () => {
        it('deve repassar id, uploadId e actorId ao service e retornar 200 com { patient }', async () => {
            const uploadId = '11111111-1111-4111-8111-111111111111';
            mockReq.params = { id: 'patient-1' };
            mockReq.body = { uploadId };
            const fakePatient = { id: 'patient-1', avatarUploadId: uploadId, avatarUrl: `/api/uploads/${uploadId}/content` };
            mockPatientsService.setAvatar.mockResolvedValue(fakePatient);

            await patientsController.setAvatar(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.setAvatar).toHaveBeenCalledWith('patient-1', uploadId, 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ patient: fakePatient });
        });
    });

    describe('[method]: #removeAvatar', () => {
        it('deve repassar id e actorId ao service e retornar 200 com { patient }', async () => {
            mockReq.params = { id: 'patient-1' };
            const fakePatient = { id: 'patient-1', avatarUploadId: null, avatarUrl: null };
            mockPatientsService.removeAvatar.mockResolvedValue(fakePatient);

            await patientsController.removeAvatar(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.removeAvatar).toHaveBeenCalledWith('patient-1', 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ patient: fakePatient });
        });
    });

    describe('[method]: #delete', () => {
        it('deve repassar id e actorId ao service e retornar 204 sem corpo', async () => {
            mockReq.params = { id: 'patient-1' };
            mockPatientsService.delete.mockResolvedValue(undefined);

            await patientsController.delete(mockReq as Request, mockRes as Response);

            expect(mockPatientsService.delete).toHaveBeenCalledWith('patient-1', 'actor-123');
            expect(mockRes.status).toHaveBeenCalledWith(204);
            expect(mockRes.send).toHaveBeenCalledOnce();
        });
    });
});
