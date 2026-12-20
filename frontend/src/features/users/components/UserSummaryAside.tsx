import { Avatar } from '@/shared/components/ui/Avatar';
import { TwoFactorStatusText } from '@/shared/components/ui/StatusIndicator';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import {
    Building2,
    CheckCircle2,
    Clock,
    Mail,
    Phone,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { ApiUser } from '../types';

interface UserSummaryAsideProps {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    fallbackName: string;
    userDetail?: ApiUser;
    selectedDepartmentsCount?: number;
    avatarSlot?: ReactNode;
}

export function UserSummaryAside({
    firstName,
    lastName,
    email,
    phone,
    fallbackName,
    userDetail,
    selectedDepartmentsCount,
    avatarSlot,
}: UserSummaryAsideProps) {
    const previewName =
        `${capitalizeName(firstName)} ${capitalizeName(lastName)}`.trim() || fallbackName;

    return (
        <aside
            aria-label="Resumo do usuário"
            className="lg:col-span-4 lg:sticky lg:top-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
        >
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Resumo da conta
            </h2>

            {avatarSlot ? (
                <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
                    {avatarSlot}
                </div>
            ) : (
                <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <Avatar name={previewName} src={userDetail?.avatarUrl} size="lg" />
                    <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {previewName}
                        </p>
                        {userDetail?.isSuperUser && (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-300">
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                Super Administrador
                            </span>
                        )}
                    </div>
                </div>
            )}

            <dl className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                    <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>E-mail</span>
                    </dt>
                    <dd className="text-right font-medium text-slate-900 dark:text-slate-100 truncate">
                        {email || '—'}
                    </dd>
                </div>

                <div className="flex items-center justify-between gap-3">
                    <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Telefone</span>
                    </dt>
                    <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {phone || '—'}
                    </dd>
                </div>

                {selectedDepartmentsCount !== undefined && (
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Departamentos iniciais</span>
                        </dt>
                        <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {selectedDepartmentsCount}
                        </dd>
                    </div>
                )}

                {userDetail && (
                    <>
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <dt className="text-slate-500 dark:text-slate-400">Status da conta</dt>
                            <dd>
                                {userDetail.isActive ? (
                                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        Ativa
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                        Suspensa
                                    </span>
                                )}
                            </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-slate-500 dark:text-slate-400">Confirmação</dt>
                            <dd>
                                {userDetail.isEmailConfirmed ? (
                                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        Confirmado
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                        Pendente
                                    </span>
                                )}
                            </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-slate-500 dark:text-slate-400">Segundo fator</dt>
                            <dd>
                                <TwoFactorStatusText enabled={userDetail.isTwoFactorEnabled} />
                            </dd>
                        </div>
                    </>
                )}
            </dl>
        </aside>
    );
}
