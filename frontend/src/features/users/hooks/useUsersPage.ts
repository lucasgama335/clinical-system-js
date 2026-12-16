import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { useState } from 'react';
import {
    useDeleteUser,
    useRevokeUserSessions,
    useUpdateUserStatus,
    useUsersList,
} from '../api/usersQueries';
import type { ApiUser } from '../types';
import { formatUserFullName } from '../utils/userHelpers';

const PAGE_LIMIT = 20;

export type ConfirmationFilter = 'all' | 'confirmed' | 'pending';
export type AccountStatusFilter = 'all' | 'active' | 'inactive';

export type PendingUserAction =
    | { type: 'toggle-status'; user: ApiUser }
    | { type: 'revoke-sessions'; user: ApiUser }
    | { type: 'delete'; user: ApiUser };

export function useUsersPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can(PERMISSIONS.ALL));
    const canView = can(PERMISSIONS.USERS_SHOW);
    const canCreate = can(PERMISSIONS.USERS_CREATE);
    const canUpdate = can(PERMISSIONS.USERS_UPDATE);
    const canEditOrViewAccess = canUpdate || can(PERMISSIONS.USER_ACCESS_SHOW);
    const canDelete = can(PERMISSIONS.USERS_DELETE);
    const hasRowActions = canEditOrViewAccess || canDelete;

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const debouncedSearch = useDebounce(searchInput.trim(), 300);
    const [confirmFilter, setConfirmFilter] = useState<ConfirmationFilter>('all');
    const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
    const [pendingAction, setPendingAction] = useState<PendingUserAction | null>(null);

    const isEmailConfirmedParam =
        confirmFilter === 'all' ? undefined : confirmFilter === 'confirmed';
    const isActiveParam = statusFilter === 'all' ? undefined : statusFilter === 'active';

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = useUsersList(
        {
            page,
            limit: PAGE_LIMIT,
            search: debouncedSearch,
            isEmailConfirmed: isEmailConfirmedParam,
            isActive: isActiveParam,
        },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeleteUser();
    const updateStatusMutation = useUpdateUserStatus();
    const revokeSessionsMutation = useRevokeUserSessions();

    const users = data?.users ?? [];
    const meta = data?.meta;
    const hasActiveFilters =
        debouncedSearch.length > 0 || confirmFilter !== 'all' || statusFilter !== 'all';

    const canDeleteTarget = (target: ApiUser): boolean => {
        if (!canDelete) return false;
        if (target.id === currentUser?.id) return false;
        if (target.isSuperUser && !isActorSuperAdmin) return false;
        return true;
    };

    const canManageTargetAccount = (target: ApiUser): boolean => {
        if (!canUpdate) return false;
        if (target.id === currentUser?.id) return false;
        if (target.isSuperUser && !isActorSuperAdmin) return false;
        return true;
    };

    const getDisabledActionTooltip = (target: ApiUser, action: 'delete' | 'manage'): string => {
        if (target.id === currentUser?.id) {
            return action === 'delete'
                ? 'Você não pode excluir sua própria conta'
                : 'Você não pode executar esta ação na sua própria conta';
        }
        return action === 'delete'
            ? 'Apenas Super Admins podem excluir outro Super Admin'
            : 'Apenas Super Admins podem gerenciar a conta de outro Super Admin';
    };

    const handleConfirmDelete = async () => {
        if (pendingAction?.type !== 'delete') return;
        const target = pendingAction.user;
        try {
            await deleteMutation.mutateAsync(target.id);
            if (users.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Usuário removido',
                description: `${formatUserFullName(target)} foi excluído e seus acessos revogados.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir usuário',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmToggleStatus = async () => {
        if (pendingAction?.type !== 'toggle-status') return;
        const target = pendingAction.user;
        const nextActive = !target.isActive;
        try {
            await updateStatusMutation.mutateAsync({
                id: target.id,
                isActive: nextActive,
            });
            addToast({
                variant: nextActive ? 'success' : 'info',
                title: nextActive ? 'Conta reativada' : 'Conta suspensa',
                description: nextActive
                    ? `${formatUserFullName(target)} já pode acessar o sistema novamente.`
                    : `${formatUserFullName(target)} foi suspenso e todas as sessões foram encerradas.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: nextActive ? 'Falha ao reativar conta' : 'Falha ao suspender conta',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmRevokeSessions = async () => {
        if (pendingAction?.type !== 'revoke-sessions') return;
        const target = pendingAction.user;
        try {
            await revokeSessionsMutation.mutateAsync(target.id);
            addToast({
                variant: 'info',
                title: 'Sessões encerradas',
                description: `Todas as sessões e dispositivos confiáveis de ${formatUserFullName(target)} foram revogados.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao encerrar sessões',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        setPage(1);
    };

    const handleStatusFilterChange = (value: AccountStatusFilter) => {
        setStatusFilter(value);
        setPage(1);
    };

    const handleConfirmFilterChange = (value: ConfirmationFilter) => {
        setConfirmFilter(value);
        setPage(1);
    };

    const resetFilters = () => {
        setSearchInput('');
        setConfirmFilter('all');
        setStatusFilter('all');
        setPage(1);
    };

    return {
        loadingMyPermissions,
        canView,
        canCreate,
        canUpdate,
        canEditOrViewAccess,
        canDelete,
        hasRowActions,
        page,
        setPage,
        searchInput,
        confirmFilter,
        statusFilter,
        pendingAction,
        setPendingAction,
        users,
        meta,
        hasActiveFilters,
        loadingList,
        isFetching,
        isError,
        error,
        refetch,
        isUpdatingStatus: updateStatusMutation.isPending,
        isRevokingSessions: revokeSessionsMutation.isPending,
        isDeletingUser: deleteMutation.isPending,
        canDeleteTarget,
        canManageTargetAccount,
        getDisabledActionTooltip,
        handleConfirmDelete,
        handleConfirmToggleStatus,
        handleConfirmRevokeSessions,
        handleSearchChange,
        handleStatusFilterChange,
        handleConfirmFilterChange,
        resetFilters,
    };
}
