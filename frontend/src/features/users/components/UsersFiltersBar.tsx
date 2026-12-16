import { SearchInput } from '@/shared/components/ui/SearchInput';
import { cn } from '@/shared/utils/cn';
import type { AccountStatusFilter, ConfirmationFilter } from '../hooks/useUsersPage';

const CONFIRMATION_TABS: readonly { id: ConfirmationFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'confirmed', label: 'Confirmados' },
    { id: 'pending', label: 'Pendentes' },
];

interface UsersFiltersBarProps {
    searchInput: string;
    statusFilter: AccountStatusFilter;
    confirmFilter: ConfirmationFilter;
    onSearchChange: (value: string) => void;
    onStatusFilterChange: (value: AccountStatusFilter) => void;
    onConfirmFilterChange: (value: ConfirmationFilter) => void;
}

export function UsersFiltersBar({
    searchInput,
    statusFilter,
    confirmFilter,
    onSearchChange,
    onStatusFilterChange,
    onConfirmFilterChange,
}: UsersFiltersBarProps) {
    return (
        <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput
                value={searchInput}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar por nome ou e-mail..."
                aria-label="Buscar usuários"
                containerClassName="flex-1 lg:max-w-md"
            />

            <div className="flex flex-wrap items-center gap-2.5">
                <select
                    value={statusFilter}
                    onChange={(e) => onStatusFilterChange(e.target.value as AccountStatusFilter)}
                    aria-label="Filtrar usuários por status da conta"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 focus:border-brand-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                >
                    <option value="all">Status: Todos</option>
                    <option value="active">Apenas ativos</option>
                    <option value="inactive">Apenas suspensos</option>
                </select>

                <div
                    role="group"
                    aria-label="Filtrar usuários por confirmação de e-mail"
                    className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800"
                >
                    {CONFIRMATION_TABS.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            aria-pressed={confirmFilter === tab.id}
                            onClick={() => onConfirmFilterChange(tab.id)}
                            className={cn(
                                'min-h-9.5 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                confirmFilter === tab.id
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>
        </section>
    );
}
