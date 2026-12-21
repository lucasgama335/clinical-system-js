import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useProfessionalCommissionsList } from '../api/financialApi';
import type { ApiProfessionalCommission } from '../types';
import { COMMISSION_BASE_SHORT_LABELS, formatBpsToPercent } from '../utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { Edit2, Loader2, Percent, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ProfessionalCommissionModal } from './ProfessionalCommissionModal';

export function ProfessionalCommissionsSection() {
    const { can } = useMyPermissions();
    const canManage = can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE);

    const [search, setSearch] = useState('');
    const [editingItem, setEditingItem] = useState<ApiProfessionalCommission | null>(null);

    const {
        data: commissions = [],
        isLoading,
        isError,
        error,
        refetch,
    } = useProfessionalCommissionsList();

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return commissions;
        return commissions.filter(
            (item) =>
                item.professional.name.toLowerCase().includes(needle) ||
                item.professional.email.toLowerCase().includes(needle) ||
                item.professional.departments.some((d) => d.name.toLowerCase().includes(needle)),
        );
    }, [commissions, search]);

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        Regras de Repasse por Profissional
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Configure o percentual padrão do profissional, se o cálculo incide sobre o
                        valor líquido ou bruto e exceções por serviço.
                    </p>
                </div>

                <div className="max-w-md">
                    <SearchInput
                        surface="subtle"
                        placeholder="Buscar profissional por nome, e-mail ou departamento..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            {isLoading ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando regras de repasse...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar as regras de repasse"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : filtered.length === 0 ? (
                <EmptyState
                    icon={<Percent className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum profissional encontrado"
                    description="Ajuste o filtro de busca ou cadastre profissionais no controle de usuários."
                />
            ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <th className="py-3 px-4">Profissional</th>
                                <th className="py-3 px-4">Departamentos</th>
                                <th className="py-3 px-4">Repasse Padrão</th>
                                <th className="py-3 px-4">Base</th>
                                <th className="py-3 px-4">Exceções</th>
                                {canManage && <th className="py-3 px-4 text-right">Ações</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                            {filtered.map((item) => {
                                const councilLabel = formatProfessionalCouncilLabel(
                                    item.professional,
                                );
                                return (
                                    <tr
                                        key={item.professional.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="py-3 px-4">
                                            <div className="font-medium text-slate-900 dark:text-white">
                                                {item.professional.name}
                                            </div>
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {councilLabel ?? item.professional.email}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                                            {item.professional.departments.length > 0
                                                ? item.professional.departments
                                                      .map((d) => d.name)
                                                      .join(', ')
                                                : '—'}
                                        </td>
                                        <td className="py-3 px-4">
                                            {item.rule ? (
                                                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                                                    {formatBpsToPercent(
                                                        item.rule.defaultPercentageBps,
                                                    )}
                                                </span>
                                            ) : (
                                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                                    Não configurado
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 px-4">
                                            {item.rule ? (
                                                <span
                                                    className={cn(
                                                        'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                                        item.rule.commissionBase === 'net'
                                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                            : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
                                                    )}
                                                >
                                                    {
                                                        COMMISSION_BASE_SHORT_LABELS[
                                                            item.rule.commissionBase
                                                        ]
                                                    }
                                                </span>
                                            ) : (
                                                '—'
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                                            {item.serviceExceptions.length > 0
                                                ? `${item.serviceExceptions.length} ${
                                                      item.serviceExceptions.length === 1
                                                          ? 'serviço'
                                                          : 'serviços'
                                                  }`
                                                : 'Nenhuma'}
                                        </td>
                                        {canManage && (
                                            <td className="py-3 px-4 text-right">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    leftIcon={
                                                        <Edit2
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                    onClick={() => setEditingItem(item)}
                                                >
                                                    Configurar
                                                </Button>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            <ProfessionalCommissionModal
                open={editingItem !== null}
                onClose={() => setEditingItem(null)}
                commissionItem={editingItem}
            />
        </div>
    );
}
