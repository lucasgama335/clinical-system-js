export function FullScreenSpinner() {
    return (
        <div
            role="status"
            aria-live="polite"
            className="flex min-h-screen items-center justify-center bg-white dark:bg-slate-950"
        >
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand-700 dark:border-slate-800 dark:border-t-brand-400" />
            <span className="sr-only">Carregando sessão</span>
        </div>
    );
}
