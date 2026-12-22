import { cn } from '@/shared/utils/cn';
import type { ThemeMode } from '@/shared/types/ui';
import { Monitor } from 'lucide-react';

function LightPreviewContent() {
    return (
        <>
            <span className="flex w-6 shrink-0 flex-col gap-1 rounded-md bg-white p-1 shadow-xs ring-1 ring-slate-200/80">
                <span className="h-1.5 w-full rounded-full bg-brand-700" />
                <span className="h-1 w-full rounded-full bg-slate-200" />
                <span className="h-1 w-2/3 rounded-full bg-slate-200" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center justify-between gap-1">
                    <span className="h-1.5 w-7 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
                </span>
                <span className="grid min-h-0 flex-1 grid-cols-2 gap-1">
                    <span className="rounded-md bg-white shadow-xs ring-1 ring-slate-200/70" />
                    <span className="rounded-md bg-white shadow-xs ring-1 ring-slate-200/70" />
                </span>
            </span>
        </>
    );
}

function DarkPreviewContent() {
    return (
        <>
            <span className="flex w-6 shrink-0 flex-col gap-1 rounded-md bg-slate-900 p-1 ring-1 ring-slate-700/80">
                <span className="h-1.5 w-full rounded-full bg-brand-400" />
                <span className="h-1 w-full rounded-full bg-slate-700" />
                <span className="h-1 w-2/3 rounded-full bg-slate-700" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center justify-between gap-1">
                    <span className="h-1.5 w-7 rounded-full bg-slate-600" />
                    <span className="h-2.5 w-2.5 rounded-full bg-brand-400" />
                </span>
                <span className="grid min-h-0 flex-1 grid-cols-2 gap-1">
                    <span className="rounded-md bg-slate-800 ring-1 ring-slate-700/70" />
                    <span className="rounded-md bg-slate-800 ring-1 ring-slate-700/70" />
                </span>
            </span>
        </>
    );
}

export function ThemePreview({ mode }: { mode: ThemeMode }) {
    if (mode === 'system') {
        return (
            <span
                aria-hidden="true"
                className="relative flex h-20 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
            >
                <span className="flex w-1/2 gap-1.5 overflow-hidden bg-slate-100 p-1.5">
                    <LightPreviewContent />
                </span>
                <span className="flex w-1/2 gap-1.5 overflow-hidden border-l border-slate-300/70 bg-slate-950 p-1.5">
                    <DarkPreviewContent />
                </span>
                <span className="absolute left-1/2 top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm">
                    <Monitor className="h-3 w-3" />
                </span>
            </span>
        );
    }

    const isDark = mode === 'dark';
    return (
        <span
            aria-hidden="true"
            className={cn(
                'flex h-20 w-full gap-1.5 overflow-hidden rounded-lg border p-1.5',
                isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-100',
            )}
        >
            {isDark ? <DarkPreviewContent /> : <LightPreviewContent />}
        </span>
    );
}
