import { getValidatedParams, getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { SetUserAvatarDTO, SetUserProfessionalCouncilDocumentDTO, UsersListQuery } from './schemas/users.schemas';
import { UserService } from './users.service';

export class UsersController {
    constructor(private readonly userService: UserService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { page, limit, search, isEmailConfirmed, isActive, startDate, endDate } = getValidatedQuery<UsersListQuery>(req);
        const result = await this.userService.list(page, limit, { search, isEmailConfirmed, isActive, startDate, endDate });
        return res.status(200).json(result);
    };

    registerUser = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body;
        const actorId = req.user.id;
        const user = await this.userService.registerUser(data, actorId);
        return res.status(201).json(user);
    };

    showProfile = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const user = await this.userService.getProfile(userId);
        return res.status(200).json(user);
    };

    showPermissions = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.userService.getOwnPermissions(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    showOwnDepartments = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.userService.getOwnDepartments(req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    updateOwnProfile = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const user = await this.userService.updateOwnProfile(userId, req.body);
        return res.status(200).json(user);
    };

    setOwnAvatar = async (req: Request, res: Response): Promise<Response> => {
        const { uploadId } = req.body as SetUserAvatarDTO;
        const user = await this.userService.setOwnAvatar(req.user.id, uploadId);
        return res.status(200).json(user);
    };

    removeOwnAvatar = async (req: Request, res: Response): Promise<Response> => {
        const user = await this.userService.removeOwnAvatar(req.user.id);
        return res.status(200).json(user);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const user = await this.userService.getProfile(id);
        return res.status(200).json(user);
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const actorId = req.user.id;
        const user = await this.userService.updateUser(id, req.body, actorId);
        return res.status(200).json(user);
    };

    setUserAvatar = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const { uploadId } = req.body as SetUserAvatarDTO;
        const user = await this.userService.updateUserAvatar(id, uploadId, req.user.id);
        return res.status(200).json(user);
    };

    removeUserAvatar = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const user = await this.userService.removeUserAvatar(id, req.user.id);
        return res.status(200).json(user);
    };

    setUserProfessionalCouncilDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const { uploadId } = req.body as SetUserProfessionalCouncilDocumentDTO;
        const user = await this.userService.updateUserProfessionalCouncilDocument(id, uploadId, req.user.id);
        return res.status(200).json(user);
    };

    removeUserProfessionalCouncilDocument = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const user = await this.userService.removeUserProfessionalCouncilDocument(id, req.user.id);
        return res.status(200).json(user);
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const actorId = req.user.id;
        await this.userService.deleteUser(id, actorId);
        return res.status(204).send();
    };

    confirmEmail = async (req: Request, res: Response): Promise<Response> => {
        const { token } = req.body;
        await this.userService.confirmEmail(token);
        return res.status(200).json({ message: 'E-mail confirmado com sucesso.' });
    };

    resendConfirmationEmail = async (req: Request, res: Response): Promise<Response> => {
        await this.userService.resendConfirmEmail(req.user.id);
        return res.status(200).json({ message: 'Um novo e-mail de confirmação foi enviado para o endereço cadastrado.' });
    };

    updateStatus = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { isActive } = req.body as { isActive: boolean };
        const actorId = req.user.id;
        const user = await this.userService.updateUserStatus(id, isActive, actorId);
        return res.status(200).json(user);
    };

    changeEmail = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const { email } = req.body as { email: string };
        const actorId = req.user.id;
        const user = await this.userService.updateUser(id, { email }, actorId);
        return res.status(200).json(user);
    };

    revokeSessions = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const actorId = req.user.id;
        await this.userService.revokeUserSessions(id, actorId);
        return res.status(200).json({ message: 'Todas as sessões do usuário foram revogadas com sucesso.' });
    };
}
