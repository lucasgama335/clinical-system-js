import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { ArrowLeft, Loader2, ShieldAlert, User as UserIcon } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useUserDetail } from '../api/usersQueries';
import { CreateUserView } from '../components/CreateUserView';
import { EditUserView } from '../components/EditUserView';

export function UserFormPage() {
    const { userId } = useParams<{ userId?: string }>();
    const isEditing = Boolean(userId);

    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can(PERMISSIONS.ALL));
    const canViewUser = can(PERMISSIONS.USERS_SHOW);
    const canCreateUser = can(PERMISSIONS.USERS_CREATE);
    const canUpdateUser = can(PERMISSIONS.USERS_UPDATE);
    const canChangeUserEmail = can(PERMISSIONS.USERS_CHANGE_EMAIL);
    const canViewAccess = can(PERMISSIONS.USER_ACCESS_SHOW);
    const canViewDepartments = can(PERMISSIONS.DEPARTMENTS_SHOW);
    const canViewPermissions = can(PERMISSIONS.PERMISSIONS_SHOW);

    const canAccessPage = isEditing
        ? canViewUser && (canUpdateUser || canViewAccess)
        : canCreateUser;

    const {
        data: userDetail,
        isLoading: loadingDetail,
        isError: detailError,
        error: detailErrorObj,
    } = useUserDetail(userId, isEditing && !loadingMyPermissions && canAccessPage);

    if (loadingMyPermissions || (isEditing && loadingDetail)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>
                    {isEditing ? 'Carregando dados do usuário...' : 'Verificando permissões...'}
                </span>
            </div>
        );
    }

    if (!canAccessPage) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você não possui permissão para editar ou visualizar os acessos deste usuário.'
                        : 'Você precisa da permissão users:create para cadastrar novos usuários.'
                }
                action={
                    <Link to={APP_ROUTES.users}>
                        <Button variant="secondary" size="sm">
                            Voltar para Usuários
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !userDetail)) {
        return (
            <EmptyState
                icon={<UserIcon className="h-6 w-6" aria-hidden="true" />}
                title="Usuário não encontrado"
                description={getApiErrorMessage(
                    detailErrorObj,
                    'O usuário solicitado não está disponível ou foi removido.',
                )}
                action={
                    <Link to={APP_ROUTES.users}>
                        <Button variant="secondary" size="sm">
                            Voltar para Usuários
                        </Button>
                    </Link>
                }
            />
        );
    }

    const isEditingSelf = Boolean(userDetail) && userDetail?.id === currentUser?.id;
    const canEditTargetProfile =
        canUpdateUser && (!userDetail?.isSuperUser || isActorSuperAdmin || isEditingSelf);

    return (
        <div className="space-y-6">
            <section className="space-y-3">
                <Link
                    to={APP_ROUTES.users}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Usuários</span>
                </Link>

                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {isEditing ? 'Gerenciar usuário' : 'Novo usuário'}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {isEditing
                            ? 'Atualize os dados cadastrais e gerencie departamentos e permissões efetivas da conta.'
                            : 'Cadastre uma nova conta corporativa, defina a senha inicial e vincule os departamentos iniciais.'}
                    </p>
                </div>
            </section>

            {isEditing && userDetail ? (
                <EditUserView
                    key={userDetail.id}
                    userDetail={userDetail}
                    isEditingSelf={isEditingSelf}
                    canEditTargetProfile={canEditTargetProfile}
                    canChangeUserEmail={canChangeUserEmail}
                    canViewAccess={canViewAccess}
                />
            ) : (
                <CreateUserView
                    key="create-user"
                    canViewDepartments={canViewDepartments}
                    canViewPermissions={canViewPermissions}
                    can={can}
                />
            )}
        </div>
    );
}
