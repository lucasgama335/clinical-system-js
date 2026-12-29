import { buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useSendBudgetToDentalFollowup } from '@/features/dental-followups/api/dentalFollowupsApi';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatCentsToBRL,
} from '@/features/financial/utils/money';
import { usePatientBudget } from '@/features/patients/api/budgetsApi';
import { useCreatePatientOdontogram } from '@/features/patients/api/patientOdontogramApi';
import { BudgetContractModal } from '@/features/patients/components/budgets/BudgetContractModal';
import { BudgetPaymentModal } from '@/features/patients/components/budgets/BudgetPaymentModal';
import { BudgetPrintModal } from '@/features/patients/components/budgets/BudgetPrintModal';
import { PatientRecordPageHeader } from '@/features/patients/components/PatientRecordPageHeader';
import {
    BUDGET_STATUS_BADGE_CLASSES,
    BUDGET_STATUS_LABELS,
    formatBudgetDate,
    formatBudgetRegions,
    hasSignedContract,
    isBudgetFinanciallyPending,
    isBudgetFinanciallySettled,
} from '@/features/patients/utils/budgets';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES,
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    SIGNATURE_SIGNER_ROLE_LABELS,
    SIGNATURE_SIGNER_STATUS_LABELS,
} from '@/features/patients/utils/documentSignatures';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    Clock,
    FileSignature,
    FileText,
    Loader2,
    Lock,
    Printer,
    ReceiptText,
    Send,
    Smile,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { usePatientRecordContext } from './patientRecordContext';

export function PatientBudgetDetailPage() {
    const { budgetId } = useParams<{ budgetId: string }>();
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { patient, canViewClinical, canUpdateClinical } = usePatientRecordContext();
    const { can, canAny } = useMyPermissions();
    const canRegisterPayments = canAny([
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_UPDATE,
    ]);
    const canManageDentalFollowups = can(PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE);

    const { data: budget, isLoading, isError, error, refetch } = usePatientBudget(
        patient.id,
        budgetId ?? null,
        Boolean(budgetId),
    );
    const createOdontogramMutation = useCreatePatientOdontogram(patient.id);
    const sendToDentalFollowupMutation = useSendBudgetToDentalFollowup();

    const [printModalOpen, setPrintModalOpen] = useState(false);
    const [contractModalOpen, setContractModalOpen] = useState(false);
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [followupConfirmOpen, setFollowupConfirmOpen] = useState(false);

    const goBack = () => {
        void navigate(buildRoute('patientRecordBudgets', { patientId: patient.id }));
    };

    const openOdontogram = (odontogramId: string) => {
        const base = buildRoute('patientRecordOdontogram', { patientId: patient.id });
        void navigate(`${base}?odontogramId=${encodeURIComponent(odontogramId)}`);
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Carregando orçamento...
            </div>
        );
    }

    if (isError || !budget) {
        return (
            <EmptyState
                icon={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
                title="Não foi possível abrir o orçamento"
                description={getApiErrorMessage(error, 'Orçamento não encontrado ou indisponível para o seu acesso.')}
                action={
                    <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                        <Button variant="primary" size="sm" onClick={goBack}>
                            Voltar para orçamentos
                        </Button>
                    </div>
                }
            />
        );
    }

    const financiallyPending = isBudgetFinanciallyPending(budget);
    const financiallySettled = isBudgetFinanciallySettled(budget);
    const signedContract = hasSignedContract(budget);
    const canManage = budget.capabilities.canManage;
    const contract = budget.contract;
    const signature = contract?.signature ?? null;
    const canOpenContract = Boolean(contract) || (budget.status === 'approved' && canManage);
    const contractActionLabel = contract
        ? canManage && budget.status === 'approved'
            ? 'Editar contrato'
            : 'Ver contrato'
        : 'Gerar contrato';

    const canOpenBudgetOdontogram = budget.hasDentalItems && Boolean(budget.odontogramId) && canViewClinical;
    const canCreateBudgetOdontogram =
        budget.status === 'approved' &&
        budget.hasDentalItems &&
        !budget.odontogramId &&
        canViewClinical &&
        canUpdateClinical;
    const dentalItemsCount = budget.items.filter((item) => item.serviceType === 'odontologia').length;
    const canSendToDentalFollowup =
        budget.status === 'approved' &&
        budget.hasDentalItems &&
        dentalItemsCount > 0 &&
        canManage &&
        canManageDentalFollowups;
    const alreadySentToDentalFollowup =
        dentalItemsCount > 0 && budget.dentalFollowupCount >= dentalItemsCount;

    const handleSendToDentalFollowup = async () => {
        if (sendToDentalFollowupMutation.isPending) return;
        try {
            const result = await sendToDentalFollowupMutation.mutateAsync({
                patientId: patient.id,
                budgetId: budget.id,
            });
            addToast({
                variant: 'success',
                title: 'Orçamento enviado ao FollowUp Odontológico',
                description:
                    result.createdCount > 0
                        ? `${result.createdCount} ${result.createdCount === 1 ? 'serviço odontológico adicionado' : 'serviços odontológicos adicionados'} ao FollowUp.`
                        : 'Os serviços odontológicos deste orçamento já estavam no FollowUp.',
            });
            setFollowupConfirmOpen(false);
        } catch (err) {
            setFollowupConfirmOpen(false);
            addToast({
                variant: 'error',
                title: 'Não foi possível enviar ao FollowUp Odontológico',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleCreateOdontogram = async () => {
        if (createOdontogramMutation.isPending) return;
        try {
            const created = await createOdontogramMutation.mutateAsync({
                budgetId: budget.id,
                teeth: {},
                generalNotes: null,
            });
            addToast({
                variant: 'success',
                title: 'Odontograma criado',
                description: `Odontograma vinculado ao orçamento nº ${budget.number}.`,
            });
            openOdontogram(created.id);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível criar o odontograma',
                description: getApiErrorMessage(err),
            });
        }
    };

    const financialOrder = budget.financialOrder;
    const remainingCents = financialOrder
        ? Math.max(0, financialOrder.grossTotalCents - financialOrder.totalPaidCents)
        : 0;
    const paidProgress =
        financialOrder && financialOrder.grossTotalCents > 0
            ? Math.min(
                  100,
                  Math.round(
                      (financialOrder.totalPaidCents / financialOrder.grossTotalCents) * 100,
                  ),
              )
            : 0;

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={ReceiptText}
                title={`Orçamento nº ${budget.number}`}
                description={
                    <span>
                        {budget.description} · Paciente: {getPatientDisplayName(patient)}
                    </span>
                }
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={goBack}
                        >
                            Voltar
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => setPrintModalOpen(true)}
                        >
                            Imprimir
                        </Button>
                        {canOpenBudgetOdontogram && budget.odontogramId && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<Smile className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => openOdontogram(budget.odontogramId!)}
                            >
                                Abrir odontograma
                            </Button>
                        )}
                        {canCreateBudgetOdontogram && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={createOdontogramMutation.isPending}
                                leftIcon={<Smile className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => void handleCreateOdontogram()}
                            >
                                Criar odontograma
                            </Button>
                        )}
                        {canSendToDentalFollowup && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={sendToDentalFollowupMutation.isPending}
                                disabled={alreadySentToDentalFollowup}
                                leftIcon={
                                    alreadySentToDentalFollowup ? (
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                                onClick={() => {
                                    if (!alreadySentToDentalFollowup) {
                                        setFollowupConfirmOpen(true);
                                    }
                                }}
                            >
                                {alreadySentToDentalFollowup
                                    ? 'Enviado ao FollowUp Odontológico'
                                    : 'Enviar ao FollowUp Odontológico'}
                            </Button>
                        )}
                        {canRegisterPayments && financialOrder && financiallyPending && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<Wallet className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => setPaymentModalOpen(true)}
                            >
                                Registrar pagamento
                            </Button>
                        )}
                        {canOpenContract && (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<FileSignature className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => setContractModalOpen(true)}
                            >
                                {contractActionLabel}
                            </Button>
                        )}
                    </>
                }
            />

            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                    <span
                        className={cn(
                            'inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-semibold',
                            BUDGET_STATUS_BADGE_CLASSES[budget.status],
                        )}
                    >
                        {BUDGET_STATUS_LABELS[budget.status]}
                    </span>
                    {signedContract && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200">
                            <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
                            Contrato assinado digitalmente
                        </span>
                    )}
                    {budget.status === 'approved' && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Orçamento bloqueado para edição
                        </span>
                    )}
                    {!canManage && (
                        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                            Somente visualização
                        </span>
                    )}
                </div>

                {budget.status === 'rejected' && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <div className="space-y-0.5">
                            <p className="font-semibold">Orçamento reprovado — somente visualização</p>
                            <p>
                                {budget.rejectionReason
                                    ? `Motivo: ${budget.rejectionReason}`
                                    : 'Nenhum motivo informado.'}
                                {budget.rejectedAt
                                    ? ` · ${formatDateTime(budget.rejectedAt, { withSeconds: false })}`
                                    : ''}
                                {budget.rejectedBy?.name ? ` por ${budget.rejectedBy.name}` : ''}
                            </p>
                        </div>
                    </div>
                )}
                {budget.status === 'approved' && budget.approvedAt && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <p>
                            Aprovado em {formatDateTime(budget.approvedAt, { withSeconds: false })}
                            {budget.approvedBy?.name ? ` por ${budget.approvedBy.name}` : ''}. O orçamento
                            está bloqueado para edição e possui lançamento financeiro vinculado.
                        </p>
                    </div>
                )}

                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800">
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Data do orçamento</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {formatBudgetDate(budget.issueDate)}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Vencimento</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {budget.dueDate ? formatBudgetDate(budget.dueDate) : 'Sem vencimento informado'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Profissional responsável</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {budget.responsibleProfessional.name}
                            {budget.responsibleProfessional.councilRegistration ? (
                                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    {budget.responsibleProfessional.councilRegistration}
                                </span>
                            ) : null}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Criado por</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {budget.createdByName ??
                                (budget.createdById ? 'Usuário removido' : 'Não informado')}{' '}
                            ·{' '}
                            {formatDateTime(budget.createdAt, { withSeconds: false })}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Última atualização</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {formatDateTime(budget.updatedAt, { withSeconds: false })}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500 dark:text-slate-400">Origem</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                            {budget.sourceBudgetId ? 'Cópia de outro orçamento' : 'Orçamento original'}
                        </dd>
                    </div>
                </dl>

                {budget.notes && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Observações
                        </p>
                        <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">
                            {budget.notes}
                        </p>
                    </div>
                )}
            </section>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
                <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Serviços do orçamento
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Itens, profissionais realizantes, dentes/regiões e valores.
                            </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {budget.items.length} {budget.items.length === 1 ? 'serviço' : 'serviços'}
                        </span>
                    </div>

                    <div className="space-y-2.5">
                        {budget.items.map((item, index) => (
                            <article
                                key={item.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-white text-xs font-bold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                                                {index + 1}
                                            </span>
                                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {item.serviceName}
                                            </h4>
                                            <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                                {CLINICAL_SERVICE_CATEGORY_LABELS[item.category]}
                                            </span>
                                            {item.serviceType === 'odontologia' && (
                                                <span className="rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 dark:border-brand-800 dark:bg-brand-500/15 dark:text-brand-200">
                                                    Odontologia
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                            Profissional realizante:{' '}
                                            <span className="font-medium text-slate-700 dark:text-slate-200">
                                                {item.professionalName}
                                            </span>
                                        </p>
                                        {item.serviceType === 'odontologia' && (
                                            <div className="mt-2">
                                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                                    Dentes e regiões
                                                </p>
                                                {item.regions.length === 0 ? (
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                                        Nenhum dente ou região informado.
                                                    </p>
                                                ) : (
                                                    <>
                                                        <div className="mt-1 flex flex-wrap gap-1">
                                                            {item.regions.map((region) => (
                                                                <span
                                                                    key={`${region.kind}:${region.code}`}
                                                                    className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-500/15 dark:text-brand-200"
                                                                >
                                                                    {formatBudgetRegions([region])}
                                                                    {!item.singleValueForRegions &&
                                                                    region.priceCents !== null
                                                                        ? ` · ${formatCentsToBRL(region.priceCents)}`
                                                                        : ''}
                                                                </span>
                                                            ))}
                                                        </div>
                                                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                                            {item.singleValueForRegions
                                                                ? 'Valor único para todas as regiões selecionadas.'
                                                                : 'Cada região possui valor próprio, somado no total do serviço.'}
                                                        </p>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                            Valor
                                        </p>
                                        <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                                            {formatCentsToBRL(item.totalPriceCents)}
                                        </p>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>

                <aside className="space-y-4">
                    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center gap-2">
                            <Wallet className="h-4 w-4 text-brand-700 dark:text-brand-400" aria-hidden="true" />
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Resumo financeiro
                            </h3>
                        </div>
                        <dl className="space-y-2 text-sm">
                            <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                                <dt>Subtotal</dt>
                                <dd className="font-mono font-medium text-slate-900 dark:text-white">
                                    {formatCentsToBRL(budget.subtotalCents)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                                <dt>Desconto</dt>
                                <dd className="font-mono font-medium text-amber-700 dark:text-amber-300">
                                    - {formatCentsToBRL(budget.discountCents)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-2 border-t border-slate-200 pt-2 text-base font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                                <dt>Total do orçamento</dt>
                                <dd className="font-mono text-brand-800 dark:text-brand-300">
                                    {formatCentsToBRL(budget.totalCents)}
                                </dd>
                            </div>
                        </dl>

                        <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Lançamento financeiro vinculado
                            </p>
                            {!financialOrder ? (
                                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                                    O lançamento financeiro é criado automaticamente quando o orçamento é aprovado.
                                </p>
                            ) : (
                                <>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span
                                            className={cn(
                                                'inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold',
                                                FINANCIAL_ORDER_STATUS_BADGE_CLASSES[financialOrder.status],
                                            )}
                                        >
                                            {FINANCIAL_ORDER_STATUS_LABELS[financialOrder.status]}
                                        </span>
                                        {financiallyPending && (
                                            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                                <Clock className="h-3 w-3" aria-hidden="true" />
                                                Pendência financeira
                                            </span>
                                        )}
                                        {financiallySettled && (
                                            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                                Quitado
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-950/40">
                                            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                                Pago
                                            </span>
                                            <strong className="font-mono text-slate-900 dark:text-white">
                                                {formatCentsToBRL(financialOrder.totalPaidCents)}
                                            </strong>
                                        </div>
                                        <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-950/40">
                                            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                                Restante
                                            </span>
                                            <strong className="font-mono text-slate-900 dark:text-white">
                                                {formatCentsToBRL(remainingCents)}
                                            </strong>
                                        </div>
                                    </div>
                                    <div>
                                        <div
                                            role="progressbar"
                                            aria-label="Progresso de pagamento do orçamento"
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={paidProgress}
                                            className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                                        >
                                            <div
                                                className={cn(
                                                    'h-full rounded-full transition-[width]',
                                                    financiallySettled
                                                        ? 'bg-emerald-500'
                                                        : 'bg-brand-600',
                                                )}
                                                style={{ width: `${paidProgress}%` }}
                                            />
                                        </div>
                                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                            {paidProgress}% de{' '}
                                            {formatCentsToBRL(financialOrder.grossTotalCents)} pagos
                                        </p>
                                    </div>
                                    {canRegisterPayments && financiallyPending && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            className="w-full"
                                            leftIcon={<Wallet className="h-3.5 w-3.5" aria-hidden="true" />}
                                            onClick={() => setPaymentModalOpen(true)}
                                        >
                                            Registrar pagamento
                                        </Button>
                                    )}
                                </>
                            )}
                        </div>
                    </section>

                    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center gap-2">
                            <FileSignature className="h-4 w-4 text-brand-700 dark:text-brand-400" aria-hidden="true" />
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Contrato de prestação de serviços
                            </h3>
                        </div>
                        {!contract ? (
                            <>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {budget.status === 'approved'
                                        ? 'Nenhum contrato gerado para este orçamento ainda.'
                                        : 'O contrato pode ser gerado após a aprovação do orçamento.'}
                                </p>
                                {canOpenContract && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="w-full"
                                        leftIcon={<FileSignature className="h-3.5 w-3.5" aria-hidden="true" />}
                                        onClick={() => setContractModalOpen(true)}
                                    >
                                        Gerar contrato
                                    </Button>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="space-y-1.5 text-xs">
                                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                                        {contract.title}
                                    </p>
                                    <p className="text-slate-500 dark:text-slate-400">
                                        Gerado em {formatDateTime(contract.generatedAt, { withSeconds: false })}
                                    </p>
                                    {signedContract && (
                                        <p className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                                            <FileSignature className="h-3 w-3" aria-hidden="true" />
                                            Contrato assinado digitalmente
                                        </p>
                                    )}
                                    {signature ? (
                                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                                    Assinatura digital
                                                </span>
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                                                        DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES[signature.status],
                                                    )}
                                                >
                                                    {DOCUMENT_SIGNATURE_STATUS_LABELS[signature.status]}
                                                </span>
                                            </div>
                                            {signature.signers.length > 0 && (
                                                <ul className="space-y-1.5">
                                                    {signature.signers.map((signer) => (
                                                        <li
                                                            key={signer.id}
                                                            className="flex items-start justify-between gap-2 text-[11px]"
                                                        >
                                                            <span className="min-w-0 text-slate-600 dark:text-slate-300">
                                                                <strong className="block truncate font-medium text-slate-800 dark:text-slate-100">
                                                                    {signer.name}
                                                                </strong>
                                                                {SIGNATURE_SIGNER_ROLE_LABELS[signer.role]}
                                                            </span>
                                                            <span className="shrink-0 text-slate-500 dark:text-slate-400">
                                                                {SIGNATURE_SIGNER_STATUS_LABELS[signer.status]}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {signature.signedAt && (
                                                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                                                    Assinado em{' '}
                                                    {formatDateTime(signature.signedAt, { withSeconds: false })}
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Nenhuma assinatura digital registrada.
                                        </p>
                                    )}
                                </div>
                                {canOpenContract && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="w-full"
                                        leftIcon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                                        onClick={() => setContractModalOpen(true)}
                                    >
                                        {canManage && budget.status === 'approved'
                                            ? 'Abrir / editar contrato'
                                            : 'Visualizar contrato'}
                                    </Button>
                                )}
                            </>
                        )}
                    </section>

                    {budget.financialOrder && financiallyPending && !canRegisterPayments && (
                        <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Para registrar pagamentos é necessária permissão financeira de criação ou edição.
                        </p>
                    )}
                </aside>
            </div>

            {printModalOpen && (
                <BudgetPrintModal
                    open
                    onClose={() => setPrintModalOpen(false)}
                    patient={patient}
                    budget={budget}
                />
            )}
            {contractModalOpen && (
                <BudgetContractModal
                    open
                    onClose={() => setContractModalOpen(false)}
                    patient={patient}
                    budget={budget}
                    canManage={canManage}
                />
            )}
            {paymentModalOpen && financialOrder && (
                <BudgetPaymentModal
                    open
                    orderId={financialOrder.id}
                    patientId={patient.id}
                    onClose={() => setPaymentModalOpen(false)}
                />
            )}

            <ConfirmDialog
                open={followupConfirmOpen}
                onClose={() => {
                    if (!sendToDentalFollowupMutation.isPending) {
                        setFollowupConfirmOpen(false);
                    }
                }}
                onConfirm={() => void handleSendToDentalFollowup()}
                title="Enviar orçamento ao FollowUp Odontológico?"
                description={`Os ${dentalItemsCount} ${dentalItemsCount === 1 ? 'serviço odontológico' : 'serviços odontológicos'} do orçamento #${budget.number} serão adicionados ao FollowUp Odontológico e vinculados ao lançamento financeiro existente.`}
                confirmLabel="Enviar ao FollowUp"
                loading={sendToDentalFollowupMutation.isPending}
                variant="primary"
            />
        </div>
    );
}
