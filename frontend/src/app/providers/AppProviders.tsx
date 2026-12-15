import { queryClient } from '@/shared/api/queryClient';
import { useAppStore } from '@/shared/stores/appStore';
import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router';
import { SessionCacheSynchronizer, SessionCrossTabRedirector } from './SessionSynchronizer';
import { ThemeSynchronizer } from './ThemeSynchronizer';

export function AppProviders({ children }: { children: ReactNode }) {
    const reducedMotion = useAppStore((s) => s.reducedMotion);

    return (
        <QueryClientProvider client={queryClient}>
            <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
                <ThemeSynchronizer />
                <SessionCacheSynchronizer />
                <BrowserRouter>
                    <SessionCrossTabRedirector />
                    {children}
                </BrowserRouter>
            </MotionConfig>
        </QueryClientProvider>
    );
}