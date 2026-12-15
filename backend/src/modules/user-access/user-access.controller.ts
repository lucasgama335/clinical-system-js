import { NextFunction, Request, Response } from 'express';
import { UserAccessService } from './user-access.service';

export class UserAccessController {
    constructor(private readonly userAccessService: UserAccessService) {}

    show = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id } = req.params as { id: string };
        const access = await this.userAccessService.getUserAccess(id);

        return res.status(200).json(access);
    };

    create = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id } = req.params as { id: string };
        const grantedById = req.user.id;
        const { permissions } = req.body;

        const user = await this.userAccessService.setUserPermissions(id, permissions, grantedById);

        return res.status(201).json({ user });
    };

    addPermission = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, permissionId } = req.params as { id: string; permissionId: string };
        const grantedById = req.user.id;

        const user = await this.userAccessService.addUserPermission(id, permissionId, grantedById);

        return res.status(201).json({ user });
    };

    removePermission = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, permissionId } = req.params as { id: string; permissionId: string };
        const actorId = req.user.id;

        const user = await this.userAccessService.removeUserPermission(id, permissionId, actorId);

        return res.status(200).json({ user });
    };

    deny = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id } = req.params as { id: string };
        const deniedById = req.user.id;
        const { permissions } = req.body;

        const user = await this.userAccessService.setUserDeniedPermissions(id, permissions, deniedById);

        return res.status(201).json({ user });
    };

    addDeniedPermission = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, permissionId } = req.params as { id: string; permissionId: string };
        const deniedById = req.user.id;

        const user = await this.userAccessService.addUserDeniedPermission(id, permissionId, deniedById);

        return res.status(201).json({ user });
    };

    removeDeniedPermission = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, permissionId } = req.params as { id: string; permissionId: string };
        const actorId = req.user.id;

        const user = await this.userAccessService.removeUserDeniedPermission(id, permissionId, actorId);

        return res.status(200).json({ user });
    };

    setDepartments = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id } = req.params as { id: string };
        const grantedById = req.user.id;
        const { departments } = req.body;

        const user = await this.userAccessService.setUserDepartments(id, departments, grantedById);

        return res.status(200).json({ user });
    };

    addDepartment = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, departmentId } = req.params as { id: string; departmentId: string };
        const grantedById = req.user.id;

        const user = await this.userAccessService.addUserDepartment(id, departmentId, grantedById);

        return res.status(201).json({ user });
    };

    removeDepartment = async (req: Request, res: Response, _next: NextFunction): Promise<Response> => {
        const { id, departmentId } = req.params as { id: string; departmentId: string };
        const actorId = req.user.id;

        const user = await this.userAccessService.removeUserDepartment(id, departmentId, actorId);

        return res.status(200).json({ user });
    };
}
