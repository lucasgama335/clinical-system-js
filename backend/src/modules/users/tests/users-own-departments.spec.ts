import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { IUsersRepository } from '../repositories/users.repository';
import { User } from '../types/users.types';
import { UsersController } from '../users.controller';
import { UserService } from '../users.service';

describe('[UNIT TEST]: Módulo de Usuários - Meus Departamentos (GET /users/me/departments)', () => {
    it('UserService.getOwnDepartments deve retornar os departamentos do próprio usuário ordenados alfabeticamente', async () => {
        const now = new Date();
        const userId = '22222222-2222-4222-8222-222222222221';
        const mockUsersRepo = {
            findById: vi.fn().mockResolvedValue({ id: userId } as User),
        } as unknown as IUsersRepository;

        const mockUserDeptsRepo: Pick<IUserDepartmentsRepository, 'getDepartmentsByUserId'> = {
            getDepartmentsByUserId: vi.fn().mockResolvedValue([
                { id: 'd2', name: 'Pediatria', description: null, hideInExternalMessages: false, createdById: null, updatedById: null, createdAt: now, updatedAt: now },
                { id: 'd1', name: 'Cardiologia', description: null, hideInExternalMessages: false, createdById: null, updatedById: null, createdAt: now, updatedAt: now },
            ] satisfies Department[]),
        };

        const service = new UserService({
            userRepository: mockUsersRepo,
            hashProvider: {} as IHashProvider,
            tokenProvider: {} as ITokenProvider,
            mailProvider: {} as IMailProvider,
            userPermissionsProvider: {} as IUserPermissionsProvider,
            userDepartmentsRepository: mockUserDeptsRepo,
        });

        const result = await service.getOwnDepartments(userId);
        expect(result.departments.map((d) => d.name)).toEqual(['Cardiologia', 'Pediatria']);
    });

    it('UserService.getOwnDepartments deve lançar 404 quando o usuário não existe', async () => {
        const mockUsersRepo = { findById: vi.fn().mockResolvedValue(null) } as unknown as IUsersRepository;
        const service = new UserService({
            userRepository: mockUsersRepo,
            hashProvider: {} as IHashProvider,
            tokenProvider: {} as ITokenProvider,
            mailProvider: {} as IMailProvider,
            userPermissionsProvider: {} as IUserPermissionsProvider,
        });

        await expect(service.getOwnDepartments('missing-id')).rejects.toMatchObject({
            statusCode: 404,
            message: 'Usuário não encontrado.',
        });
    });

    it('UsersController.showOwnDepartments deve definir Cache-Control: no-store e retornar 200', async () => {
        const mockService = {
            getOwnDepartments: vi.fn().mockResolvedValue({ departments: [{ id: 'd1', name: 'Cardiologia' }] }),
        } as unknown as UserService;
        const controller = new UsersController(mockService);
        const req = { user: { id: 'user-1' } } as unknown as Request;
        const res = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        } as unknown as Response;

        await controller.showOwnDepartments(req, res);

        expect(mockService.getOwnDepartments).toHaveBeenCalledWith('user-1');
        expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ departments: [{ id: 'd1', name: 'Cardiologia' }] });
    });
});
