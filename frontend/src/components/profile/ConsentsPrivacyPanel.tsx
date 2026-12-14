import {
    useMyConsents,
    useRegisterConsent,
    useRevokeConsent,
    type ApiUserConsent,
    type ConsentPolicyDefinition,
    type ConsentType,
} from '@/hooks/useConsentsQueries';
import { getApiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    FileText,
    History,
    Loader2,
    MinusCircle,
    ShieldAlert,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';

function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function ConsentsPrivacyPanel({ enabled = true }: { enabled?: boolean }) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: overview, isLoading, isError, error, refetch } = useMyConsents(enabled);

    const registerMutation = useRegisterConsent();
    const revokeMutation = useRevokeConsent();

    const [mutatingType, setMutatingType] = useState<ConsentType | null>(null);
    const [readingPolicy, setReadingPolicy] = useState<ConsentPolicyDefinition | null>(null);
    const [confirmingRevokePolicy, setConfirmingRevokePolicy] =
        useState<ConsentPolicyDefinition | null>(null);

    const activeByType = useMemo(() => {
        const map = new Map<ConsentType, ApiUserConsent>();
        for (const item of overview?.active ?? []) {
            if (item.revokedAt === null && !map.has(item.type)) {
                map.set(item.type, item);
            }
        }
        return map;
    }, [overview?.active]);

    const policyTitleByType = useMemo(() => {
        const map = new Map<ConsentType, string>();
        for (const policy of overview?.policies ?? []) {
            map.set(policy.type, policy.title);
        }
        return map;
    }, [overview?.policies]);

    const handleGrant = async (policy: ConsentPolicyDefinition) => {
        setMutatingType(policy.type);
        try {
            await registerMutation.mutateAsync({
                type: policy.type,
                version: policy.version,
            });
            addToast({
                variant: 'success',
                title: 'Consentimento registrado',
                description: `${policy.title} (v${policy.version}) ativado com sucesso.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível registrar o consentimento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setMutatingType(null);
        }
    };

    const executeRevoke = async (policy: ConsentPolicyDefinition) => {
        setMutatingType(policy.type);
        try {
            await revokeMutation.mutateAsync(policy.type);
            setConfirmingRevokePolicy(null);
            addToast({
                variant: 'info',
                title: 'Consentimento revogado',
                description: policy.required
                    ? `${policy.title} foi revogado. Para continuar usando o painel será necessário aceitá-lo novamente.`
                    : `${policy.title} foi desativado.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível revogar o consentimento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setMutatingType(null);
        }
    };

    const handleToggle = (policy: ConsentPolicyDefinition, nextChecked: boolean) => {
        if (nextChecked) {
            void handleGrant(policy);
            return;
        }

        if (policy.required) {
            setConfirmingRevokePolicy(policy);
            return;
        }

        void executeRevoke(policy);
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando seus termos e consentimentos...</span>
            </div>
        );
    }

    if (isError || !overview) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Não foi possível carregar seus consentimentos"
                description={getApiErrorMessage(error)}
                action={
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    return (
        <div className="space-y-6">
            {/* Card 1: Políticas vigentes e preferências */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Termos e preferências de privacidade (LGPD)
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Gerencie seus consentimentos vigentes. Consentimentos opcionais podem ser
                        alterados livremente; a revogação de termos obrigatórios pausa o acesso até
                        novo aceite.
                    </p>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {overview.policies.map((policy) => {
                        const active = activeByType.get(policy.type);
                        const isAcceptedCurrent = Boolean(
                            active && active.version === policy.version,
                        );
                        const isOutdated = Boolean(active && active.version !== policy.version);
                        const isBusy = mutatingType === policy.type;

                        return (
                            <div
                                key={policy.type}
                                className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                            >
                                <div className="min-w-0 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            {policy.title}
                                        </h3>
                                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                            v{policy.version}
                                        </span>
                                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                            · {policy.required ? 'Obrigatório' : 'Opcional'}
                                        </span>
                                    </div>

                                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                        {policy.summary}
                                    </p>

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs">
                                        {isAcceptedCurrent && active ? (
                                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                                                <CheckCircle2
                                                    className="h-3.5 w-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                Aceito em {formatDateTime(active.acceptedAt)}
                                            </span>
                                        ) : isOutdated && active ? (
                                            <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                                                <Clock
                                                    className="h-3.5 w-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                Versão anterior aceita (v{active.version}) —
                                                atualização pendente
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
                                                <MinusCircle
                                                    className="h-3.5 w-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                Não aceito
                                            </span>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => setReadingPolicy(policy)}
                                            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                        >
                                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                            <span>Ler texto completo</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 sm:pt-1">
                                    {isBusy && (
                                        <Loader2
                                            className="h-4 w-4 animate-spin text-slate-400"
                                            aria-hidden="true"
                                        />
                                    )}
                                    <Switch
                                        checked={isAcceptedCurrent}
                                        disabled={isBusy}
                                        onChange={(next) => handleToggle(policy, next)}
                                        ariaLabel={`${isAcceptedCurrent ? 'Revogar' : 'Aceitar'} ${policy.title}`}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* Card 2: Histórico imutável de consentimentos */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Histórico de aceites e revogações ({overview.history.length})
                    </h2>
                </div>

                {overview.history.length === 0 ? (
                    <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                        Nenhum registro de consentimento encontrado até o momento.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                            <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                    <th className="py-2.5 pr-4 font-semibold">Política</th>
                                    <th className="py-2.5 px-3 font-semibold">Versão</th>
                                    <th className="py-2.5 px-3 font-semibold">Aceito em</th>
                                    <th className="py-2.5 px-3 font-semibold">Revogado em</th>
                                    <th className="py-2.5 pl-3 font-semibold text-right">IP</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {overview.history.map((entry) => (
                                    <tr key={entry.id}>
                                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">
                                            {policyTitleByType.get(entry.type) ?? entry.type}
                                        </td>
                                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                            v{entry.version}
                                        </td>
                                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                            {formatDateTime(entry.acceptedAt)}
                                        </td>
                                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {entry.revokedAt ? (
                                                formatDateTime(entry.revokedAt)
                                            ) : (
                                                <span className="font-sans font-medium text-emerald-700 dark:text-emerald-400">
                                                    Vigente
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 pl-3 font-mono tabular-nums text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {entry.ipAddress}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* Modal de leitura integral */}
            <Modal
                open={Boolean(readingPolicy)}
                onClose={() => setReadingPolicy(null)}
                title={readingPolicy?.title ?? ''}
                description={
                    readingPolicy
                        ? `Versão ${readingPolicy.version} · Vigente desde ${readingPolicy.effectiveAt}`
                        : undefined
                }
                size="lg"
            >
                {readingPolicy && (
                    <div className="space-y-4">
                        <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                            {readingPolicy.content}
                        </div>
                        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setReadingPolicy(null)}
                            >
                                Fechar
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* Modal de confirmação para revogação de termo obrigatório */}
            <Modal
                open={Boolean(confirmingRevokePolicy)}
                onClose={() => setConfirmingRevokePolicy(null)}
                title="Revogar termo obrigatório?"
                description="Você tem direito legal de revogar este consentimento a qualquer momento (LGPD Art. 8º, § 5º)."
                size="sm"
            >
                {confirmingRevokePolicy && (
                    <div className="space-y-5">
                        <div
                            role="alert"
                            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                                Como <strong>{confirmingRevokePolicy.title}</strong> é necessário
                                para operação da conta, ao confirmar a revogação seu acesso ao
                                painel será imediatamente redirecionado para a tela de termos até
                                que um novo aceite seja registrado.
                            </span>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setConfirmingRevokePolicy(null)}
                            >
                                Manter ativo
                            </Button>
                            <Button
                                type="button"
                                variant="danger"
                                loading={revokeMutation.isPending}
                                onClick={() => void executeRevoke(confirmingRevokePolicy)}
                            >
                                Confirmar revogação
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
