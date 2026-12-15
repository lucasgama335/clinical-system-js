import { SeasonalEffects } from '@/features/seasonal/components/SeasonalEffects';
import { ToastViewport } from '@/shared/components/feedback/ToastViewport';
import { AppProviders } from './providers/AppProviders';
import { AppRoutes } from './router/AppRoutes';

export function App() {
    return (
        <AppProviders>
            <AppRoutes />
            <SeasonalEffects />
            <ToastViewport />
        </AppProviders>
    );
}