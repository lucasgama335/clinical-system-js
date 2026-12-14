import { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AuditLogsController } from '../audit-logs.controller';
import { AuditLogsService } from '../audit-logs.service';

describe('[UNIT TEST]: Módulo de Auditoria - Controller', () => {
    it('deve listar logs por cursor com filtros e definir Cache-Control: no-store', async () => {
        const listResult = {
            logs: [],
            meta: { limit: 20, hasMore: false, nextCursor: null },
        };

        const mockService = {
            list: vi.fn().mockResolvedValue(listResult),
        } as unknown as AuditLogsService;

        const controller = new AuditLogsController(mockService);

        const startDate = new Date('2026-01-01T00:00:00.000Z');
        const req = {
            query: {
                limit: 20,
                cursor: 'encoded-cursor-token',
                actorId: '123e4567-e89b-42d3-a456-426614174000',
                status: 'failure',
                startDate,
            },
        } as unknown as Request;

        const res = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        } as unknown as Response;

        await controller.list(req, res);

        expect(mockService.list).toHaveBeenCalledWith(
            20,
            {
                actorId: '123e4567-e89b-42d3-a456-426614174000',
                subjectId: undefined,
                entityType: undefined,
                entityId: undefined,
                action: undefined,
                status: 'failure',
                startDate,
                endDate: undefined,
            },
            'encoded-cursor-token',
        );
        expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(listResult);
    });
});
