import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import { Navigate } from 'react-router';

export function RootEntry() {
    const status = useAuthStore((s) => s.status);

    if (status === 'loading') return <FullScreenSpinner />;

    return <Navigate to={status === 'authenticated' ? '/app' : '/login'} replace />;
}