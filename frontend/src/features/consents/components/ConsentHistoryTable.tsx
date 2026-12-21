import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import type { ApiUserConsent, ConsentType } from '../types';

interface ConsentHistoryTableProps {
    history: readonly ApiUserConsent[];
    policyTitleByType: ReadonlyMap<ConsentType, string>;
    density?: 'default' | 'compact';
}

export function ConsentHistoryTable({
    history,
    policyTitleByType,
    density = 'default',
}: ConsentHistoryTableProps) {
    const isCompact = density === 'compact';

    return (
        <div
            className={cn(
                isCompact
                    ? 'max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800'
                    : 'overflow-x-auto',
            )}
        >
            <table
                className={cn(
                    'w-full border-collapse text-left',
                    isCompact ? 'text-[11px]' : 'text-xs',
                )}
            >
                <thead
                    className={cn(
                        'text-slate-500 dark:text-slate-400',
                        isCompact && 'bg-slate-50 dark:bg-slate-950/60',
                    )}
                >
                    <tr
                        className={cn(
                            !isCompact && 'border-b border-slate-200 dark:border-slate-800',
                        )}
                    >
                        <th
                            className={cn('font-semibold', isCompact ? 'px-3 py-2' : 'py-2.5 pr-4')}
                        >
                            Política
                        </th>
                        <th
                            className={cn('font-semibold', isCompact ? 'px-3 py-2' : 'py-2.5 px-3')}
                        >
                            Versão
                        </th>
                        <th
                            className={cn('font-semibold', isCompact ? 'px-3 py-2' : 'py-2.5 px-3')}
                        >
                            {isCompact ? 'Aceito' : 'Aceito em'}
                        </th>
                        <th
                            className={cn('font-semibold', isCompact ? 'px-3 py-2' : 'py-2.5 px-3')}
                        >
                            {isCompact ? 'Revogado' : 'Revogado em'}
                        </th>
                        <th
                            className={cn(
                                'font-semibold text-right',
                                isCompact ? 'px-3 py-2' : 'py-2.5 pl-3',
                            )}
                        >
                            IP
                        </th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {history.map((entry) => (
                        <tr key={entry.id}>
                            <td
                                className={cn(
                                    'font-medium text-slate-900 dark:text-white',
                                    isCompact ? 'px-3 py-2' : 'py-3 pr-4',
                                )}
                            >
                                {policyTitleByType.get(entry.type) ?? entry.type}
                            </td>
                            <td
                                className={cn(
                                    'font-mono tabular-nums text-slate-600 dark:text-slate-300',
                                    isCompact ? 'px-3 py-2' : 'py-3 px-3',
                                )}
                            >
                                v{entry.version}
                            </td>
                            <td
                                className={cn(
                                    'font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap',
                                    isCompact ? 'px-3 py-2' : 'py-3 px-3',
                                )}
                            >
                                {formatDateTime(entry.acceptedAt)}
                            </td>
                            <td
                                className={cn(
                                    'font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap',
                                    isCompact ? 'px-3 py-2' : 'py-3 px-3',
                                )}
                            >
                                {entry.revokedAt ? (
                                    formatDateTime(entry.revokedAt)
                                ) : isCompact ? (
                                    'Vigente'
                                ) : (
                                    <span className="font-sans font-medium text-emerald-700 dark:text-emerald-400">
                                        Vigente
                                    </span>
                                )}
                            </td>
                            <td
                                className={cn(
                                    'font-mono tabular-nums text-right text-slate-500 dark:text-slate-400 whitespace-nowrap',
                                    isCompact ? 'px-3 py-2' : 'py-3 pl-3',
                                )}
                            >
                                {entry.ipAddress}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
