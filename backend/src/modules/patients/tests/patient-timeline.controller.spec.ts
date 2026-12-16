import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientTimelineController } from '../timeline/patient-timeline.controller';
import { PatientTimelineService } from '../timeline/patient-timeline.service';

describe('[UNIT TEST]: Timeline do Prontuário - Controller', () => {
    let mockTimelineService: {
        listByPatient: ReturnType<typeof vi.fn>;
    };
    let controller: PatientTimelineController;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockTimelineService = {
            listByPatient: vi.fn(),
        };

        controller = new PatientTimelineController(mockTimelineService as unknown as PatientTimelineService);

        mockReq = {
            params: { id: 'patient-123' },
            query: {},
            user: { id: 'actor-456' },
        };

        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        };
    });

    it('deve repassar id do paciente, actorId, limite, filtros e cursor ao service e definir Cache-Control: no-store', async () => {
        const startDate = new Date('2026-01-01T00:00:00.000Z');
        const endDate = new Date('2026-12-31T23:59:59.999Z');

        mockReq.query = {
            limit: 25,
            cursor: 'encoded-cursor-token',
            category: 'registration',
            startDate,
            endDate,
        } as unknown as Request['query'];

        const fakeResponse = {
            events: [],
            meta: {
                limit: 25,
                hasMore: false,
                nextCursor: null,
                canViewClinical: true,
            },
        };
        mockTimelineService.listByPatient.mockResolvedValue(fakeResponse);

        await controller.list(mockReq as Request, mockRes as Response);

        expect(mockTimelineService.listByPatient).toHaveBeenCalledWith(
            'patient-123',
            'actor-456',
            25,
            {
                category: 'registration',
                startDate,
                endDate,
            },
            'encoded-cursor-token',
        );
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(fakeResponse);
    });
});
