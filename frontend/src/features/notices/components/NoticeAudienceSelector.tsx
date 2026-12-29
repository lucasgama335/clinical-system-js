import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { cn } from '@/shared/utils/cn';
import { Building2, Check, Loader2, ShieldAlert, Users } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { NoticeAudienceDepartment, NoticeAudienceType, NoticeAudienceUser } from '../types';

interface NoticeAudienceSelectorProps {
    audienceType: NoticeAudienceType;
    departmentIds: string[];
    userIds: string[];
    departments: NoticeAudienceDepartment[];
    users: NoticeAudienceUser[];
    loading: boolean;
    errorMessage?: string;
    onAudienceTypeChange: (type: NoticeAudienceType) => void;
    onToggleDepartment: (id: string) => void;
    onToggleUser: (id: string) => void;
}

const MAX_VISIBLE_USERS = 100;

const AUDIENCE_OPTIONS: readonly {
    value: NoticeAudienceType;
    title: string;
    description: string;
}[] = [
    {
        value: 'all',
        title: 'Todos os usuários',
        description: 'O aviso será exibido para todos os usuários ativos do sistema.',
    },
    {
        value: 'departments',
        title: 'Departamentos específicos',
        description:
            'O aviso será exibido apenas para usuários vinculados aos departamentos escolhidos.',
    },
    {
        value: 'users',
        title: 'Usuários específicos',
        description: 'O aviso será exibido apenas para os usuários selecionados.',
    },
];

export function NoticeAudienceSelector({
    audienceType,
    departmentIds,
    userIds,
    departments,
    users,
    loading,
    errorMessage,
    onAudienceTypeChange,
    onToggleDepartment,
    onToggleUser,
}: NoticeAudienceSelectorProps) {
    const errorId = useId();
    const [departmentSearch, setDepartmentSearch] = useState('');
    const [userSearch, setUserSearch] = useState('');

    const filteredDepartments = useMemo(() => {
        const term = departmentSearch.trim().toLowerCase();
        if (!term) return departments;
        return departments.filter((department) => department.name.toLowerCase().includes(term));
    }, [departmentSearch, departments]);

    const filteredUsers = useMemo(() => {
        const term = userSearch.trim().toLowerCase();
        if (!term) return users;
        return users.filter(
            (user) =>
                user.name.toLowerCase().includes(term) || user.email.toLowerCase().includes(term),
        );
    }, [userSearch, users]);

    const visibleUsers = filteredUsers.slice(0, MAX_VISIBLE_USERS);
    const selectedDepartmentSet = useMemo(() => new Set(departmentIds), [departmentIds]);
    const selectedUserSet = useMemo(() => new Set(userIds), [userIds]);

    return (
        <fieldset className="space-y-3" aria-describedby={errorMessage ? errorId : undefined}>
            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Público do aviso
                <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                    *
                </span>
            </legend>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {AUDIENCE_OPTIONS.map((option) => {
                    const checked = audienceType === option.value;
                    return (
                        <label
                            key={option.value}
                            className={cn(
                                'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors',
                                checked
                                    ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500/30 dark:border-brand-400 dark:bg-brand-500/10'
                                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
                            )}
                        >
                            <input
                                type="radio"
                                name="notice-audience-type"
                                value={option.value}
                                checked={checked}
                                onChange={() => onAudienceTypeChange(option.value)}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700"
                            />
                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                                    {option.title}
                                </span>
                                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                                    {option.description}
                                </span>
                            </span>
                        </label>
                    );
                })}
            </div>

            {errorMessage && (
                <p
                    id={errorId}
                    role="alert"
                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{errorMessage}</span>
                </p>
            )}

            {audienceType === 'departments' && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            <Building2
                                className="mr-1 inline h-3.5 w-3.5 align-[-2px]"
                                aria-hidden="true"
                            />
                            Departamentos ({departmentIds.length} selecionado
                            {departmentIds.length === 1 ? '' : 's'})
                        </p>
                        <SearchInput
                            value={departmentSearch}
                            onChange={(event) => setDepartmentSearch(event.target.value)}
                            placeholder="Buscar departamento..."
                            aria-label="Buscar departamentos para o aviso"
                            surface="subtle"
                            containerClassName="sm:w-64"
                        />
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando departamentos...</span>
                        </div>
                    ) : filteredDepartments.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            {departmentSearch.trim()
                                ? 'Nenhum departamento encontrado para a busca.'
                                : 'Nenhum departamento disponível.'}
                        </p>
                    ) : (
                        <div
                            role="group"
                            aria-label="Selecionar departamentos"
                            className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
                        >
                            {filteredDepartments.map((department) => {
                                const checked = selectedDepartmentSet.has(department.id);
                                return (
                                    <label
                                        key={department.id}
                                        className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => onToggleDepartment(department.id)}
                                            className="h-4 w-4 shrink-0 accent-brand-700"
                                        />
                                        <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">
                                            {department.name}
                                        </span>
                                        {checked && (
                                            <Check
                                                className="h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-300"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {audienceType === 'users' && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            <Users
                                className="mr-1 inline h-3.5 w-3.5 align-[-2px]"
                                aria-hidden="true"
                            />
                            Usuários ({userIds.length} selecionado
                            {userIds.length === 1 ? '' : 's'})
                        </p>
                        <SearchInput
                            value={userSearch}
                            onChange={(event) => setUserSearch(event.target.value)}
                            placeholder="Buscar por nome ou e-mail..."
                            aria-label="Buscar usuários para o aviso"
                            surface="subtle"
                            containerClassName="sm:w-72"
                        />
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando usuários...</span>
                        </div>
                    ) : visibleUsers.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            {userSearch.trim()
                                ? 'Nenhum usuário encontrado para a busca.'
                                : 'Nenhum usuário ativo disponível.'}
                        </p>
                    ) : (
                        <>
                            <div
                                role="group"
                                aria-label="Selecionar usuários"
                                className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
                            >
                                {visibleUsers.map((user) => {
                                    const checked = selectedUserSet.has(user.id);
                                    return (
                                        <label
                                            key={user.id}
                                            className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => onToggleUser(user.id)}
                                                className="h-4 w-4 shrink-0 accent-brand-700"
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-slate-800 dark:text-slate-100">
                                                    {user.name}
                                                </span>
                                                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                                                    {user.email}
                                                </span>
                                            </span>
                                            {checked && (
                                                <Check
                                                    className="h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-300"
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </label>
                                    );
                                })}
                            </div>
                            {filteredUsers.length > visibleUsers.length && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Mostrando {visibleUsers.length} de {filteredUsers.length}{' '}
                                    usuários. Refine a busca para localizar outros.
                                </p>
                            )}
                        </>
                    )}
                </div>
            )}
        </fieldset>
    );
}

export function NoticeAudienceOptionsError({
    message,
    onRetry,
}: {
    message: string;
    onRetry: () => void;
}) {
    return (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between">
            <span>{message}</span>
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                Tentar novamente
            </Button>
        </div>
    );
}
