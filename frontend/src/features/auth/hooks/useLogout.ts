import { APP_ROUTES } from '@/app/router/routeMeta';
import { logoutRequest } from '@/features/auth/api/authQueries';
import { invalidateLocalSession } from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';

interface LogoutOptions {
    showToast?: boolean;
}

export function useLogout() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const logout = async (options?: LogoutOptions) => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);

        try {
            await logoutRequest();
        } catch {
            // Mesmo em falha de rede ou erro no servidor, encerramos a sessão local com segurança
        } finally {
            invalidateLocalSession(true);
            queryClient.clear();
            setIsLoggingOut(false);
            navigate(APP_ROUTES.login, { replace: true });

            if (options?.showToast) {
                addToast({
                    variant: 'info',
                    title: 'Sessão encerrada',
                    description: 'Você saiu do painel com segurança.',
                });
            }
        }
    };

    return { logout, isLoggingOut };
}
