import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentGrantsService } from '../appointment-grants.service';
import { AppointmentsController } from '../appointments.controller';
import { AppointmentsService } from '../appointments.service';

describe('[UNIT TEST]: Módulo de Agendamentos - AppointmentsController', () => {
    let controller: AppointmentsController;
    let mockAppointmentsService: {
        getAccessSummary: ReturnType<typeof vi.fn>;
        getActiveAttendance: ReturnType<typeof vi.fn>;
        getWaitingQueue: ReturnType<typeof vi.fn>;
        list: ReturnType<typeof vi.fn>;
        getSummary: ReturnType<typeof vi.fn>;
        listProfessionals: ReturnType<typeof vi.fn>;
        checkConflicts: ReturnType<typeof vi.fn>;
        show: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        updateStatus: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
    };
    let mockGrantsService: {
        createGrant: ReturnType<typeof vi.fn>;
        listGrants: ReturnType<typeof vi.fn>;
        revokeGrant: ReturnType<typeof vi.fn>;
    };
    let mockRes: {
        setHeader: ReturnType<typeof vi.fn>;
        status: ReturnType<typeof vi.fn>;
        json: ReturnType<typeof vi.fn>;
        send: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
        mockAppointmentsService = {
            getAccessSummary: vi.fn(),
            getActiveAttendance: vi.fn(),
            getWaitingQueue: vi.fn(),
            list: vi.fn(),
            getSummary: vi.fn(),
            listProfessionals: vi.fn(),
            checkConflicts: vi.fn(),
            show: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            updateStatus: vi.fn(),
            delete: vi.fn(),
        };
        mockGrantsService = {
            createGrant: vi.fn(),
            listGrants: vi.fn(),
            revokeGrant: vi.fn(),
        };
        controller = new AppointmentsController(
            mockAppointmentsService as unknown as AppointmentsService,
            mockGrantsService as unknown as AppointmentGrantsService,
        );
        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis(),
        };
    });

    it('access, activeAttendance e waitingQueue devem delegar para req.user.id com Cache-Control: no-store', async () => {
        const accessData = { canAccess: true, visibilityScope: 'own', hasActiveGrants: false };
        const activeData = { appointment: { id: 'apt-1' }, canComplete: true };
        const queueData = { items: [{ id: 'apt-2' }], isMultiSchedule: false };

        mockAppointmentsService.getAccessSummary.mockResolvedValue(accessData);
        mockAppointmentsService.getActiveAttendance.mockResolvedValue(activeData);
        mockAppointmentsService.getWaitingQueue.mockResolvedValue(queueData);

        const req = { user: { id: 'doc-1' } } as unknown as Request;

        await controller.access(req, mockRes as unknown as Response);
        expect(mockAppointmentsService.getAccessSummary).toHaveBeenCalledWith('doc-1');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(accessData);

        await controller.activeAttendance(req, mockRes as unknown as Response);
        expect(mockAppointmentsService.getActiveAttendance).toHaveBeenCalledWith('doc-1');
        expect(mockRes.json).toHaveBeenCalledWith(activeData);

        await controller.waitingQueue(req, mockRes as unknown as Response);
        expect(mockAppointmentsService.getWaitingQueue).toHaveBeenCalledWith('doc-1');
        expect(mockRes.json).toHaveBeenCalledWith(queueData);
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('createGrant, listGrants e revokeGrant devem delegar ao AppointmentGrantsService', async () => {
        const grant = { id: 'grant-1' };
        mockGrantsService.createGrant.mockResolvedValue(grant);
        mockGrantsService.listGrants.mockResolvedValue([grant]);
        mockGrantsService.revokeGrant.mockResolvedValue(undefined);

        await controller.createGrant({ body: { targetProfessionalId: 'doc-2' }, user: { id: 'admin-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockGrantsService.createGrant).toHaveBeenCalledWith({ targetProfessionalId: 'doc-2' }, 'admin-1');
        expect(mockRes.status).toHaveBeenCalledWith(201);
        expect(mockRes.json).toHaveBeenCalledWith({ grant });

        await controller.listGrants({ query: { includeExpired: false }, user: { id: 'admin-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockGrantsService.listGrants).toHaveBeenCalledWith({ includeExpired: false }, 'admin-1');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ grants: [grant] });

        await controller.revokeGrant({ params: { grantId: 'grant-1' }, user: { id: 'admin-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockGrantsService.revokeGrant).toHaveBeenCalledWith('grant-1', 'admin-1');
        expect(mockRes.status).toHaveBeenCalledWith(204);
        expect(mockRes.send).toHaveBeenCalledOnce();
    });

    it('list, summary, professionals, conflicts e show devem delegar e responder 200', async () => {
        mockAppointmentsService.list.mockResolvedValue({ appointments: [], meta: { total: 0 } });
        mockAppointmentsService.getSummary.mockResolvedValue({ countByDate: {}, dailySummary: {} });
        mockAppointmentsService.listProfessionals.mockResolvedValue([{ id: 'doc-1' }]);
        mockAppointmentsService.checkConflicts.mockResolvedValue([{ id: 'apt-c' }]);
        mockAppointmentsService.show.mockResolvedValue({ id: 'apt-1' });

        await controller.list({ query: { search: 'Ana' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.list).toHaveBeenCalledWith('doc-1', { search: 'Ana' });

        await controller.summary({ query: { selectedDate: '2026-12-16' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.getSummary).toHaveBeenCalledWith('doc-1', { selectedDate: '2026-12-16' });

        await controller.professionals({ user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.listProfessionals).toHaveBeenCalledWith('doc-1');
        expect(mockRes.json).toHaveBeenCalledWith({ professionals: [{ id: 'doc-1' }] });

        await controller.conflicts({ query: { professionalId: 'doc-1' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.checkConflicts).toHaveBeenCalledWith('doc-1', { professionalId: 'doc-1' });
        expect(mockRes.json).toHaveBeenCalledWith({ conflicts: [{ id: 'apt-c' }] });

        await controller.show({ params: { id: 'apt-1' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.show).toHaveBeenCalledWith('apt-1', 'doc-1');
        expect(mockRes.json).toHaveBeenCalledWith({ appointment: { id: 'apt-1' } });
    });

    it('create, update, updateStatus e delete devem retornar 201, 200, 200 e 204', async () => {
        const appointment = { id: 'apt-1', status: 'scheduled' };
        mockAppointmentsService.create.mockResolvedValue(appointment);
        mockAppointmentsService.update.mockResolvedValue(appointment);
        mockAppointmentsService.updateStatus.mockResolvedValue({ ...appointment, status: 'completed' });
        mockAppointmentsService.delete.mockResolvedValue(undefined);

        await controller.create({ body: { patientName: 'Maria' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.create).toHaveBeenCalledWith({ patientName: 'Maria' }, 'doc-1');
        expect(mockRes.status).toHaveBeenCalledWith(201);

        await controller.update({ params: { id: 'apt-1' }, body: { notes: 'Obs' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.update).toHaveBeenCalledWith('apt-1', { notes: 'Obs' }, 'doc-1');
        expect(mockRes.status).toHaveBeenCalledWith(200);

        await controller.updateStatus(
            { params: { id: 'apt-1' }, body: { status: 'completed' }, user: { id: 'doc-1' } } as unknown as Request,
            mockRes as unknown as Response,
        );
        expect(mockAppointmentsService.updateStatus).toHaveBeenCalledWith('apt-1', { status: 'completed' }, 'doc-1');
        expect(mockRes.status).toHaveBeenCalledWith(200);

        await controller.delete({ params: { id: 'apt-1' }, user: { id: 'doc-1' } } as unknown as Request, mockRes as unknown as Response);
        expect(mockAppointmentsService.delete).toHaveBeenCalledWith('apt-1', 'doc-1');
        expect(mockRes.status).toHaveBeenCalledWith(204);
    });
});
