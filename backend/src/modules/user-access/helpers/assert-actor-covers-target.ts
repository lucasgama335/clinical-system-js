import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';

/**
 * Anti-escalação / anti-sabotagem horizontal:
 * Um ator não-Super-Admin só pode gerenciar (editar, excluir ou alterar acessos)
 * contas cujas permissões efetivas sejam subconjunto das suas próprias permissões.
 */
export async function assertActorCoversTargetUserPermissions(
    actorId: string,
    targetUserId: string,
    userPermissionsProvider: IUserPermissionsProvider,
    usersRepository: Pick<IUsersRepository, 'isUserSuperAdmin'>,
): Promise<void> {
    const [actorPermissions, targetPermissions] = await Promise.all([userPermissionsProvider.getPermissions(actorId), userPermissionsProvider.getPermissions(targetUserId)]);

    if (actorPermissions.includes(PERMISSIONS.ALL)) {
        return;
    }

    const actorCoversTarget = !targetPermissions.includes(PERMISSIONS.ALL) && targetPermissions.every((code) => actorPermissions.includes(code));

    if (!actorCoversTarget) {
        const isActorSuperAdmin = await usersRepository.isUserSuperAdmin(actorId);
        if (isActorSuperAdmin) {
            return;
        }

        throw new AppError('Acesso negado. Você não pode gerenciar um usuário que possui permissões que você não possui.', 403);
    }
}
