import type { PermissionResourceCount } from '@/features/permissions/types';
import { cn } from '@/shared/utils/cn';
import { useMemo } from 'react';

interface PermissionResourceChipsProps {
    resources: readonly PermissionResourceCount[];
    activeResource: string;
    onResourceChange: (resource: string) => void;
    selectedCountByResource?: Readonly<Record<string, number>>;
}

export function PermissionResourceChips({
    resources,
    activeResource,
    onResourceChange,
    selectedCountByResource,
}: PermissionResourceChipsProps) {
    const totalAll = useMemo(
        () => resources.reduce((total, item) => total + item.total, 0),
        [resources],
    );

    const displayResources = useMemo(() => {
        const list = [...resources];
        if (activeResource !== 'all' && !list.some((item) => item.resource === activeResource)) {
            list.push({ resource: activeResource, total: 0 });
        }
        return list.sort((a, b) => a.resource.localeCompare(b.resource));
    }, [activeResource, resources]);

    if (displayResources.length <= 1 && activeResource === 'all') {
        return null;
    }

    const chipClass = (active: boolean) =>
        cn(
            'rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
            active
                ? 'border-brand-600 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
        );

    return (
        <div
            role="group"
            aria-label="Filtrar permissões por recurso"
            className="flex flex-wrap items-center gap-1.5"
        >
            <button
                type="button"
                aria-pressed={activeResource === 'all'}
                onClick={() => onResourceChange('all')}
                className={cn(chipClass(activeResource === 'all'), 'font-medium')}
            >
                Todos ({totalAll})
            </button>
            {displayResources.map(({ resource, total }) => {
                const selected = selectedCountByResource?.[resource];
                const isActive = activeResource === resource;
                return (
                    <button
                        key={resource}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onResourceChange(isActive ? 'all' : resource)}
                        className={cn(chipClass(isActive), 'font-mono')}
                    >
                        {resource}{' '}
                        <span className="opacity-80">
                            {selected !== undefined ? `${selected}/${total}` : total}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
