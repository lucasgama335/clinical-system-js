import { clearRefreshTokenCookie } from '@/common/utils/set-refresh-token-cookie';
import { clearTrustedDeviceCookie, TRUSTED_DEVICE_COOKIE_NAME } from '@/common/utils/set-trusted-device-cookie';
import { Request, Response } from 'express';
import { ConfirmTwoFactorDTO, DisableTwoFactorDTO, RegenerateBackupCodesDTO } from './schemas/two-factor.schemas';
import { TwoFactorService } from './two-factor.service';
export class TwoFactorController {
    constructor(private readonly twoFactorService: TwoFactorService) {}
    status = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.twoFactorService.getStatus(req.user.id);
        return res.status(200).json(result);
    };
    setup = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.twoFactorService.setup(req.user.id);
        return res.status(200).json(result);
    };
    confirm = async (req: Request, res: Response): Promise<Response> => {
        const { code, password } = req.body as ConfirmTwoFactorDTO;
        const result = await this.twoFactorService.confirm(req.user.id, code, password);
        return res.status(200).json(result);
    };
    disable = async (req: Request, res: Response): Promise<Response> => {
        const payload = req.body as DisableTwoFactorDTO;
        await this.twoFactorService.disable(req.user.id, payload);
        clearRefreshTokenCookie(res);
        clearTrustedDeviceCookie(res);
        return res.status(204).send();
    };
    regenerateBackupCodes = async (req: Request, res: Response): Promise<Response> => {
        const { password, code } = req.body as RegenerateBackupCodesDTO;
        const result = await this.twoFactorService.regenerateBackupCodes(req.user.id, password, code);
        return res.status(200).json(result);
    };
    listTrustedDevices = async (req: Request, res: Response): Promise<Response> => {
        const currentDeviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME] as string | undefined;
        const devices = await this.twoFactorService.listTrustedDevices(req.user.id, currentDeviceToken);
        return res.status(200).json({ devices });
    };
    revokeTrustedDevice = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const currentDeviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME] as string | undefined;
        const { isCurrentDevice } = await this.twoFactorService.revokeTrustedDevice(req.user.id, id, currentDeviceToken);
        if (isCurrentDevice) {
            clearTrustedDeviceCookie(res);
        }
        return res.status(204).send();
    };
    revokeAllTrustedDevices = async (req: Request, res: Response): Promise<Response> => {
        await this.twoFactorService.revokeAllTrustedDevices(req.user.id);
        clearTrustedDeviceCookie(res);
        return res.status(204).send();
    };
}
