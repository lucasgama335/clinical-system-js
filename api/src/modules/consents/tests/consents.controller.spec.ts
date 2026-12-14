/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsentsController } from '../consents.controller';
import { ConsentsService } from '../consents.service';

describe('[UNIT TEST]: Módulo de Consentimentos - Controller', () => {
    let consentsController: ConsentsController;
    let mockConsentsService: any;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockConsentsService = {
            getPolicies: vi.fn(),
            getMyConsents: vi.fn(),
            registerConsent: vi.fn(),
            registerConsentsBatch: vi.fn(),
            revokeMyConsent: vi.fn(),
            getUserConsents: vi.fn(),
        };

        consentsController = new ConsentsController(mockConsentsService as ConsentsService);

        mockReq = {
            user: { id: 'user-123' } as any,
            body: {},
            params: {},
            headers: { 'user-agent': 'Vitest-Agent' },
            ip: '127.0.0.1',
            socket: { remoteAddress: '127.0.0.1' } as any,
        };

        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
        };
    });

    it('#listPolicies deve retornar 200 com o catálogo vigente e Cache-Control: no-store', async () => {
        const fakePolicies = [{ type: 'terms_of_service', version: '1.0.0', required: true }];
        mockConsentsService.getPolicies.mockReturnValue(fakePolicies);

        await consentsController.listPolicies(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.getPolicies).toHaveBeenCalledOnce();
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ policies: fakePolicies });
    });

    it('#listMine deve retornar 200 com consentimentos ativos, histórico e Cache-Control: no-store', async () => {
        const fakeOverview = { active: [], history: [], policies: [], pendingRequired: [], isCompliant: true };
        mockConsentsService.getMyConsents.mockResolvedValue(fakeOverview);

        await consentsController.listMine(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.getMyConsents).toHaveBeenCalledWith('user-123');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(fakeOverview);
    });

    it('#register deve retornar 201 repassando IP e User-Agent ao service', async () => {
        mockReq.body = { type: 'terms_of_service', version: '1.0.0' };
        const fakeConsent = { id: 'consent-1', userId: 'user-123', type: 'terms_of_service', version: '1.0.0' };
        mockConsentsService.registerConsent.mockResolvedValue(fakeConsent);

        await consentsController.register(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.registerConsent).toHaveBeenCalledWith('user-123', { type: 'terms_of_service', version: '1.0.0' }, '127.0.0.1', 'Vitest-Agent');
        expect(mockRes.status).toHaveBeenCalledWith(201);
        expect(mockRes.json).toHaveBeenCalledWith(fakeConsent);
    });

    it('#registerBatch deve retornar 201 com o overview atualizado e Cache-Control: no-store', async () => {
        mockReq.body = {
            consents: [
                { type: 'terms_of_service', version: '1.0.0' },
                { type: 'privacy_policy', version: '1.0.0' },
            ],
        };
        const fakeOverview = { active: [], history: [], policies: [], pendingRequired: [], isCompliant: true };
        mockConsentsService.registerConsentsBatch.mockResolvedValue(fakeOverview);

        await consentsController.registerBatch(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.registerConsentsBatch).toHaveBeenCalledWith('user-123', mockReq.body, '127.0.0.1', 'Vitest-Agent');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(201);
        expect(mockRes.json).toHaveBeenCalledWith(fakeOverview);
    });

    it('#revoke deve retornar 200 ao revogar consentimento do usuário logado', async () => {
        mockReq.params = { type: 'marketing' };
        const fakeRevoked = { id: 'consent-2', type: 'marketing', revokedAt: new Date() };
        mockConsentsService.revokeMyConsent.mockResolvedValue(fakeRevoked);

        await consentsController.revoke(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.revokeMyConsent).toHaveBeenCalledWith('user-123', 'marketing');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(fakeRevoked);
    });

    it('#listByUser deve retornar 200 com os consentimentos do usuário informado em :id e Cache-Control: no-store', async () => {
        mockReq.params = { id: 'target-user-999' };
        const fakeOverview = { active: [], history: [], policies: [], pendingRequired: [], isCompliant: false };
        mockConsentsService.getUserConsents.mockResolvedValue(fakeOverview);

        await consentsController.listByUser(mockReq as Request, mockRes as Response);

        expect(mockConsentsService.getUserConsents).toHaveBeenCalledWith('target-user-999', 'user-123');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(fakeOverview);
    });
});
