import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AppProviders } from './providers/AppProviders';
import { AppRoutes } from './router/AppRoutes';

interface RootErrorBoundaryState {
    hasError: boolean;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, RootErrorBoundaryState> {
    state: RootErrorBoundaryState = { hasError: false };

    static getDerivedStateFromError(): RootErrorBoundaryState {
        return { hasError: true };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error('[RootErrorBoundary] Erro inesperado na aplicação:', error, info);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center text-slate-900 dark:bg-slate-950 dark:text-slate-100">
                    <h1 className="text-xl font-semibold">Ocorreu um erro inesperado</h1>
                    <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
                        Não foi possível continuar exibindo a aplicação. Recarregue a página para
                        tentar novamente.
                    </p>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                    >
                        Recarregar página
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

export function App() {
    return (
        <RootErrorBoundary>
            <AppProviders>
                <AppRoutes />
            </AppProviders>
        </RootErrorBoundary>
    );
}
