import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import type { PendingUserAction } from '../hooks/useUsersPage';
import { formatUserFullName } from '../utils/userHelpers';

interface UserActionConfirmDialogsProps {
    pendingAction: PendingUserAction | null;
    isUpdatingStatus: boolean;
    isRevokingSessions: boolean;
    isDeletingUser: boolean;
    onClose: () => void;
    onConfirmToggleStatus: () => void;
    onConfirmRevokeSessions: () => void;
    onConfirmDelete: () => void;
}

export function UserActionConfirmDialogs({
    pendingAction,
    isUpdatingStatus,
    isRevokingSessions,
    isDeletingUser,
    onClose,
    onConfirmToggleStatus,
    onConfirmRevokeSessions,
    onConfirmDelete,
}: UserActionConfirmDialogsProps) {
    const togglingUser = pendingAction?.type === 'toggle-status' ? pendingAction.user : null;
    const revokingUser = pendingAction?.type === 'revoke-sessions' ? pendingAction.user : null;
    const deletingUser = pendingAction?.type === 'delete' ? pendingAction.user : null;

    return (
        <>
            <ConfirmDialog
                open={Boolean(togglingUser)}
                onClose={onClose}
                onConfirm={onConfirmToggleStatus}
                title={togglingUser?.isActive ? 'Suspender conta' : 'Reativar conta'}
                description={
                    togglingUser?.isActive
                        ? 'O usuário será desconectado imediatamente de todos os dispositivos e impedido de fazer login.'
                        : 'O usuário voltará a ter permissão para autenticar normalmente na plataforma.'
                }
                confirmLabel={
                    togglingUser?.isActive ? 'Confirmar suspensão' : 'Confirmar reativação'
                }
                variant={togglingUser?.isActive ? 'danger' : 'primary'}
                loading={isUpdatingStatus}
            >
                <p>
                    Tem certeza que deseja {togglingUser?.isActive ? 'suspender' : 'reativar'}{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {togglingUser ? formatUserFullName(togglingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(revokingUser)}
                onClose={onClose}
                onConfirm={onConfirmRevokeSessions}
                title="Encerrar sessões do usuário"
                description="Todos os tokens de acesso, refresh tokens e dispositivos confiáveis 2FA serão revogados imediatamente."
                confirmLabel="Encerrar sessões"
                variant="danger"
                loading={isRevokingSessions}
            >
                <p>
                    Deseja desconectar todos os dispositivos ativos de{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {revokingUser ? formatUserFullName(revokingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(deletingUser)}
                onClose={onClose}
                onConfirm={onConfirmDelete}
                title="Excluir usuário"
                description="Todas as sessões serão revogadas imediatamente e o histórico de tentativas de login será anonimizado (LGPD)."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={isDeletingUser}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingUser ? formatUserFullName(deletingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </>
    );
}
