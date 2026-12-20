/* eslint-disable @typescript-eslint/no-explicit-any */
import { TRUSTED_DEVICE_COOKIE_NAME } from '@/common/utils/set-trusted-device-cookie';
import { env } from '@/env';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TwoFactorController } from '../two-factor.controller';
import { TwoFactorService } from '../two-factor.service';

describe('[UNIT TEST]: TwoFactorController', () => {
    let mockService: { [K in keyof TwoFactorService]: ReturnType<typeof vi.fn> };
    let controller: TwoFactorController;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockService = {
            getStatus: vi.fn(),
            setup: vi.fn(),
            confirm: vi.fn(),
            disable: vi.fn(),
            regenerateBackupCodes: vi.fn(),
            listTrustedDevices: vi.fn(),
            revokeTrustedDevice: vi.fn(),
            revokeAllTrustedDevices: vi.fn(),
        };

        controller = new TwoFactorController(mockService as unknown as TwoFactorService);

        mockReq = {
            user: { id: 'user-1' } as any,
            body: {},
            params: {},
            cookies: {},
        };

        mockRes = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            send: vi.fn().mockReturnThis(),
            clearCookie: vi.fn().mockReturnThis(),
        };
    });

    it('status: deve retornar 200 com o status do 2FA do usuário autenticado', async () => {
        const fakeStatus = { isTwoFactorEnabled: true, remainingBackupCodes: 8, trustedDevicesCount: 1 };
        mockService.getStatus.mockResolvedValue(fakeStatus);

        await controller.status(mockReq as Request, mockRes as Response);

        expect(mockService.getStatus).toHaveBeenCalledWith('user-1');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(fakeStatus);
    });

    it('confirm: deve repassar userId, code e password e retornar 200 com os códigos de recuperação', async () => {
        mockReq.body = { code: '123456', password: 'Password@123' };
        mockService.confirm.mockResolvedValue({ backupCodes: ['AAAA-BBBB-23'] });

        await controller.confirm(mockReq as Request, mockRes as Response);

        expect(mockService.confirm).toHaveBeenCalledWith('user-1', '123456', 'Password@123');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ backupCodes: ['AAAA-BBBB-23'] });
    });

    it('disable: deve repassar payload completo (senha + TOTP/recoveryCode), limpar cookies refreshToken e trustedDevice e retornar 204', async () => {
        mockReq.body = { password: 'Password@123', code: '654321' };
        mockService.disable.mockResolvedValue(undefined);

        await controller.disable(mockReq as Request, mockRes as Response);

        expect(mockService.disable).toHaveBeenCalledWith('user-1', { password: 'Password@123', code: '654321' });
        expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', expect.objectContaining({ path: env.AUTH_ROUTE_PREFIX, httpOnly: true }));
        expect(mockRes.clearCookie).toHaveBeenCalledWith(TRUSTED_DEVICE_COOKIE_NAME, expect.objectContaining({ path: env.AUTH_ROUTE_PREFIX }));
        expect(mockRes.clearCookie).toHaveBeenCalledTimes(2);
        expect(mockRes.status).toHaveBeenCalledWith(204);
        expect(mockRes.send).toHaveBeenCalled();
    });

    it('disable: não deve limpar cookies nem retornar 204 quando o serviço rejeitar', async () => {
        mockReq.body = { password: 'Password@123', recoveryCode: 'INVALID-CODE' };
        mockService.disable.mockRejectedValue(new Error('invalid recovery code'));

        await expect(controller.disable(mockReq as Request, mockRes as Response)).rejects.toThrow('invalid recovery code');

        expect(mockRes.clearCookie).not.toHaveBeenCalled();
        expect(mockRes.status).not.toHaveBeenCalled();
    });

    it('regenerateBackupCodes: deve repassar userId, password e code TOTP e retornar 200 com os novos códigos', async () => {
        mockReq.body = { password: 'Password@123', code: '654321' };
        mockService.regenerateBackupCodes.mockResolvedValue({ backupCodes: ['CCCC-DDDD-23'] });

        await controller.regenerateBackupCodes(mockReq as Request, mockRes as Response);

        expect(mockService.regenerateBackupCodes).toHaveBeenCalledWith('user-1', 'Password@123', '654321');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ backupCodes: ['CCCC-DDDD-23'] });
    });

    it('listTrustedDevices: deve repassar o cookie trustedDevice atual para marcar isCurrent', async () => {
        mockReq.cookies = { [TRUSTED_DEVICE_COOKIE_NAME]: 'raw-cookie-token' };
        mockService.listTrustedDevices.mockResolvedValue([{ id: 'dev-1', isCurrent: true }]);

        await controller.listTrustedDevices(mockReq as Request, mockRes as Response);

        expect(mockService.listTrustedDevices).toHaveBeenCalledWith('user-1', 'raw-cookie-token');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ devices: [{ id: 'dev-1', isCurrent: true }] });
    });

    it('revokeTrustedDevice: deve limpar o cookie quando o dispositivo revogado for o atual', async () => {
        mockReq.params = { id: 'dev-current' };
        mockReq.cookies = { [TRUSTED_DEVICE_COOKIE_NAME]: 'raw-cookie-token' };
        mockService.revokeTrustedDevice.mockResolvedValue({ isCurrentDevice: true });

        await controller.revokeTrustedDevice(mockReq as Request, mockRes as Response);

        expect(mockService.revokeTrustedDevice).toHaveBeenCalledWith('user-1', 'dev-current', 'raw-cookie-token');
        expect(mockRes.clearCookie).toHaveBeenCalledWith(TRUSTED_DEVICE_COOKIE_NAME, expect.objectContaining({ path: env.AUTH_ROUTE_PREFIX }));
        expect(mockRes.status).toHaveBeenCalledWith(204);
    });

    it('revokeTrustedDevice: não deve limpar o cookie quando o dispositivo revogado for outro', async () => {
        mockReq.params = { id: 'dev-other' };
        mockReq.cookies = { [TRUSTED_DEVICE_COOKIE_NAME]: 'raw-cookie-token' };
        mockService.revokeTrustedDevice.mockResolvedValue({ isCurrentDevice: false });

        await controller.revokeTrustedDevice(mockReq as Request, mockRes as Response);

        expect(mockRes.clearCookie).not.toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(204);
    });

    it('revokeAllTrustedDevices: deve revogar todos os dispositivos, limpar cookie e retornar 204', async () => {
        mockService.revokeAllTrustedDevices.mockResolvedValue(undefined);

        await controller.revokeAllTrustedDevices(mockReq as Request, mockRes as Response);

        expect(mockService.revokeAllTrustedDevices).toHaveBeenCalledWith('user-1');
        expect(mockRes.clearCookie).toHaveBeenCalledWith(TRUSTED_DEVICE_COOKIE_NAME, expect.objectContaining({ path: env.AUTH_ROUTE_PREFIX }));
        expect(mockRes.status).toHaveBeenCalledWith(204);
    });
});
