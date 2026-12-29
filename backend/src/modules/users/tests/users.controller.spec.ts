/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersController } from '../users.controller';
import { UserService } from '../users.service';
import { makeCreateUser, makeCreateUserDTO } from './factories/users.factory';

describe('[UNIT TEST]: Módulo de Usuários - Controller', () => {
    let usersController: UsersController;

    let mockUsersService: any;

    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockUsersService = {
            getProfile: vi.fn(),
            getOwnPermissions: vi.fn(),
            registerUser: vi.fn(),
            confirmEmail: vi.fn(),
            resendConfirmEmail: vi.fn(),
            setOwnAvatar: vi.fn(),
            removeOwnAvatar: vi.fn(),
            updateUserAvatar: vi.fn(),
            removeUserAvatar: vi.fn(),
            updateUserProfessionalCouncilDocument: vi.fn(),
            removeUserProfessionalCouncilDocument: vi.fn(),
        };

        usersController = new UsersController(mockUsersService as UserService);

        mockReq = {
            query: {},
            params: {},
            body: {},
            user: { id: 'user-123' } as any,
        };

        mockRes = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
            send: vi.fn(),
            setHeader: vi.fn(),
        };
    });

    describe('[method]: #registerUser', () => {
        it('deve retornar o usuário criado', async () => {
            mockReq.body = { firstName: 'John', lastName: 'Doe', email: 'example@gmail.com', password: 'confirm@Password123', paswwordConfirmation: 'confirm@Password123' };

            const fakeUser = makeCreateUserDTO();
            mockUsersService.registerUser.mockResolvedValue(fakeUser);

            await usersController.registerUser(mockReq as Request, mockRes as Response);

            expect(mockUsersService.registerUser).toHaveBeenCalledWith(mockReq.body, 'user-123');
            expect(mockRes.status).toHaveBeenCalledWith(201);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });
    });

    describe('[method]: #getProfile', () => {
        it('deve retornar status 200 e o perfil do usuário logado', async () => {
            const fakeProfile = makeCreateUser({ id: 'user-123' });
            mockUsersService.getProfile.mockResolvedValue(fakeProfile);

            await usersController.showProfile(mockReq as Request, mockRes as Response);

            expect(mockUsersService.getProfile).toHaveBeenCalledWith(fakeProfile.id);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeProfile);
        });
    });

    describe('[method]: #showPermissions', () => {
        it('deve retornar status 200, Cache-Control: no-store e as permissões efetivas do usuário autenticado', async () => {
            const payload = { isSuperUser: false, permissions: ['departments:show', 'users:show'] };
            mockUsersService.getOwnPermissions.mockResolvedValue(payload);

            await usersController.showPermissions(mockReq as Request, mockRes as Response);

            expect(mockUsersService.getOwnPermissions).toHaveBeenCalledWith('user-123');
            expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(payload);
        });
    });

    describe('[method]: #show', () => {
        it('deve extrair o id da rota, retornar status 200 e o corpo contendo o usuário achado', async () => {
            const fakeUser = makeCreateUser();

            mockReq.params = { id: fakeUser.id as string };
            mockUsersService.getProfile.mockResolvedValue(fakeUser);

            await usersController.show(mockReq as Request, mockRes as Response);

            expect(mockUsersService.getProfile).toHaveBeenCalledWith(fakeUser.id);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });
    });

    describe('[method]: #confirmEmail', () => {
        it('deve retornar status 200 e uma mensagem de sucesso após validar o token', async () => {
            mockReq.body = { token: '798456-asfsafaf' };

            mockUsersService.confirmEmail.mockResolvedValue();
            await usersController.confirmEmail(mockReq as Request, mockRes as Response);

            expect(mockUsersService.confirmEmail).toHaveBeenCalledWith(mockReq.body?.token);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'E-mail confirmado com sucesso.' });
        });
    });

    describe('[method]: #resendConfirmationEmail', () => {
        it('deve retornar status 200 informando que o e-mail foi reenviado para o endereço cadastrado', async () => {
            mockReq.body = { email: '798456' };

            mockUsersService.resendConfirmEmail.mockResolvedValue();
            await usersController.resendConfirmationEmail(mockReq as Request, mockRes as Response);

            expect(mockUsersService.resendConfirmEmail).toHaveBeenCalledWith(mockReq.user?.id);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Um novo e-mail de confirmação foi enviado para o endereço cadastrado.' });
        });
    });

    describe('[methods]: #setOwnAvatar / #removeOwnAvatar', () => {
        it('deve repassar uploadId e usuário autenticado ao definir o próprio avatar', async () => {
            const uploadId = '11111111-1111-4111-8111-111111111111';
            const fakeUser = { id: 'user-123', avatarUploadId: uploadId, avatarUrl: `/api/uploads/${uploadId}/content` };
            mockReq.body = { uploadId };
            mockUsersService.setOwnAvatar.mockResolvedValue(fakeUser);

            await usersController.setOwnAvatar(mockReq as Request, mockRes as Response);

            expect(mockUsersService.setOwnAvatar).toHaveBeenCalledWith('user-123', uploadId);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });

        it('deve repassar usuário autenticado ao remover o próprio avatar', async () => {
            const fakeUser = { id: 'user-123', avatarUploadId: null, avatarUrl: null };
            mockUsersService.removeOwnAvatar.mockResolvedValue(fakeUser);

            await usersController.removeOwnAvatar(mockReq as Request, mockRes as Response);

            expect(mockUsersService.removeOwnAvatar).toHaveBeenCalledWith('user-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });
    });

    describe('[methods]: #setUserAvatar / #removeUserAvatar', () => {
        it('deve repassar id validado, uploadId e ator ao definir avatar de outro usuário', async () => {
            const uploadId = '22222222-2222-4222-8222-222222222222';
            const fakeUser = { id: 'user-target', avatarUploadId: uploadId, avatarUrl: `/api/uploads/${uploadId}/content` };
            mockReq.params = { id: 'user-target' };
            mockReq.body = { uploadId };
            mockUsersService.updateUserAvatar.mockResolvedValue(fakeUser);

            await usersController.setUserAvatar(mockReq as Request, mockRes as Response);

            expect(mockUsersService.updateUserAvatar).toHaveBeenCalledWith('user-target', uploadId, 'user-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });

        it('deve repassar id validado e ator ao remover avatar de outro usuário', async () => {
            const fakeUser = { id: 'user-target', avatarUploadId: null, avatarUrl: null };
            mockReq.params = { id: 'user-target' };
            mockUsersService.removeUserAvatar.mockResolvedValue(fakeUser);

            await usersController.removeUserAvatar(mockReq as Request, mockRes as Response);

            expect(mockUsersService.removeUserAvatar).toHaveBeenCalledWith('user-target', 'user-123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });
    });

    describe('[methods]: #setUserProfessionalCouncilDocument / #removeUserProfessionalCouncilDocument', () => {
        it('deve repassar id validado, uploadId e ator ao definir documento do conselho', async () => {
            const uploadId = '22222222-2222-4222-8222-222222222222';
            const fakeUser = {
                id: 'user-target',
                professionalCouncilDocumentUploadId: uploadId,
                professionalCouncilDocumentUrl: `/api/uploads/${uploadId}/content`,
            };
            mockReq.params = { id: 'user-target' };
            mockReq.body = { uploadId };
            mockUsersService.updateUserProfessionalCouncilDocument.mockResolvedValue(fakeUser);

            await usersController.setUserProfessionalCouncilDocument(
                mockReq as Request,
                mockRes as Response,
            );

            expect(mockUsersService.updateUserProfessionalCouncilDocument).toHaveBeenCalledWith(
                'user-target',
                uploadId,
                'user-123',
            );
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });

        it('deve repassar id validado e ator ao remover documento do conselho', async () => {
            const fakeUser = {
                id: 'user-target',
                professionalCouncilDocumentUploadId: null,
                professionalCouncilDocumentUrl: null,
            };
            mockReq.params = { id: 'user-target' };
            mockUsersService.removeUserProfessionalCouncilDocument.mockResolvedValue(fakeUser);

            await usersController.removeUserProfessionalCouncilDocument(
                mockReq as Request,
                mockRes as Response,
            );

            expect(mockUsersService.removeUserProfessionalCouncilDocument).toHaveBeenCalledWith(
                'user-target',
                'user-123',
            );
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeUser);
        });
    });
});
