import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { ClipboardList, Loader2, Plus, RefreshCw, Settings2, ShieldAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import {
    useDentalFollowupBoard,
    useDentalFollowupOptions,
    useUpdateDentalFollowupStage,
} from '../api/dentalFollowupsApi';
import { CreateFollowUpModal } from '../components/CreateFollowUpModal';
import { FollowUpBoard } from '../components/FollowUpBoard';
import { FollowUpCatalogsModal } from '../components/FollowUpCatalogsModal';
import { FollowUpDetailDrawer } from '../components/FollowUpDetailDrawer';
import { FollowUpFilters } from '../components/FollowUpFilters';
import { FollowUpStageDatesModal } from '../components/FollowUpStageDatesModal';
import { UnapprovedBudgetsCard } from '../components/UnapprovedBudgetsCard';
import type { DentalFollowupBoardFilters, DentalFollowupStage } from '../types';
import { stageRequiresDates } from '../utils';

export function DentalFollowUpPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can, canAny } = useMyPermissions();
    const canManage = !loadingPermissions && can(PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE);
    const canShow =
        !loadingPermissions &&
        (can(PERMISSIONS.DENTAL_FOLLOWUPS_SHOW) || can(PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE));
    const canViewBudgets =
        !loadingPermissions &&
        canAny([
            PERMISSIONS.BUDGETS_SHOW,
            PERMISSIONS.BUDGETS_MANAGE,
            PERMISSIONS.BUDGETS_MANAGE_ALL,
        ]);
    const queryEnabled = !loadingPermissions && canShow;

    const [filters, setFilters] = useState<DentalFollowupBoardFilters>({});
    const [unapprovedBudgetsPage, setUnapprovedBudgetsPage] = useState(1);
    const [createOpen, setCreateOpen] = useState(false);
    const [catalogsOpen, setCatalogsOpen] = useState(false);
    const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
    const [movingCaseId, setMovingCaseId] = useState<string | null>(null);
    const [stageDatesModal, setStageDatesModal] = useState<{
        caseId: string;
        stage: DentalFollowupStage;
        sentDate: string | null;
        deliveryDueDate: string | null;
        expectedUpdatedAt: string;
    } | null>(null);
    const [stageDatesError, setStageDatesError] = useState<string | null>(null);
    const movingRef = useRef(false);

    const debouncedPatient = useDebounce(filters.patient?.trim() ?? '', 300);
    const debouncedTreatment = useDebounce(filters.treatment?.trim() ?? '', 300);
    const debouncedLaboratory = useDebounce(filters.laboratory?.trim() ?? '', 300);

    const boardQuery = useDentalFollowupBoard(
        {
            ...(debouncedPatient ? { patient: debouncedPatient } : {}),
            ...(debouncedTreatment ? { treatment: debouncedTreatment } : {}),
            ...(debouncedLaboratory ? { laboratory: debouncedLaboratory } : {}),
            ...(filters.overdue ? { overdue: true } : {}),
        },
        queryEnabled,
    );
    const optionsQuery = useDentalFollowupOptions(queryEnabled);
    const stageMutation = useUpdateDentalFollowupStage();

    if (!loadingPermissions && !canShow) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para acessar o FollowUp Odontológico."
                action={
                    <Link
                        to={APP_ROUTES.home}
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                        Voltar ao início
                    </Link>
                }
            />
        );
    }

    const handleMoveCase = async (caseId: string, stage: DentalFollowupStage) => {
        if (movingRef.current || movingCaseId === caseId || stageMutation.isPending) return;
        const target = boardQuery.data?.find((item) => item.id === caseId);
        if (!target || target.stage === stage) return;
        if (stageRequiresDates(stage) && (!target.sentDate || !target.deliveryDueDate)) {
            setStageDatesError(null);
            setStageDatesModal({
                caseId,
                stage,
                sentDate: target.sentDate,
                deliveryDueDate: target.deliveryDueDate,
                expectedUpdatedAt: target.updatedAt,
            });
            return;
        }
        movingRef.current = true;
        setMovingCaseId(caseId);
        try {
            await stageMutation.mutateAsync({
                id: caseId,
                payload: { stage, expectedUpdatedAt: target.updatedAt },
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível mover o serviço',
                description: getApiErrorMessage(error),
            });
        } finally {
            movingRef.current = false;
            setMovingCaseId((current) => (current === caseId ? null : current));
        }
    };

    const handleConfirmStageDates = async (dates: {
        sentDate: string;
        deliveryDueDate: string;
    }) => {
        if (!stageDatesModal) return;
        const { caseId, stage, expectedUpdatedAt } = stageDatesModal;
        setStageDatesError(null);
        setMovingCaseId(caseId);
        try {
            await stageMutation.mutateAsync({
                id: caseId,
                payload: {
                    stage,
                    sentDate: dates.sentDate,
                    deliveryDueDate: dates.deliveryDueDate,
                    expectedUpdatedAt,
                },
            });
            setStageDatesModal(null);
        } catch (error) {
            setStageDatesError(getApiErrorMessage(error));
        } finally {
            setMovingCaseId((current) => (current === caseId ? null : current));
        }
    };

    const handleFiltersChange = (next: DentalFollowupBoardFilters) => {
        setFilters(next);
        setUnapprovedBudgetsPage(1);
    };

    const handleCreated = (createdCaseId: string) => {
        setFilters({});
        setUnapprovedBudgetsPage(1);
        setSelectedCaseId(createdCaseId);
    };

    const cases = boardQuery.data ?? [];
    const isEmpty = !boardQuery.isLoading && cases.length === 0;
    const hasActiveFilters = Boolean(
        debouncedPatient || debouncedTreatment || debouncedLaboratory || filters.overdue,
    );

    return (
        <div className="mx-auto max-w-[1600px] space-y-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                        FollowUp Odontológico
                    </h1>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        Acompanhe o fluxo dos serviços odontológicos da clínica, do pré-laboratório
                        ao realizado. Arraste os cards entre as etapas para atualizar a situação.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void boardQuery.refetch()}
                        loading={boardQuery.isFetching}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Atualizar
                    </Button>
                    {canManage && (
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setCatalogsOpen(true)}
                                leftIcon={<Settings2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Rótulos e laboratórios
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setCreateOpen(true)}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Novo serviço
                            </Button>
                        </>
                    )}
                </div>
            </header>

            <FollowUpFilters
                filters={filters}
                options={optionsQuery.data}
                onChange={handleFiltersChange}
                onClear={() => handleFiltersChange({})}
            />

            {canViewBudgets && (
                <UnapprovedBudgetsCard
                    patient={debouncedPatient || undefined}
                    treatment={debouncedTreatment || undefined}
                    pausedByUnsupportedFilters={Boolean(
                        filters.laboratory?.trim() || filters.overdue,
                    )}
                    canManageFollowups={canManage}
                    page={unapprovedBudgetsPage}
                    onPageChange={setUnapprovedBudgetsPage}
                />
            )}

            {boardQuery.isError && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <span>
                        Não foi possível carregar o quadro: {getApiErrorMessage(boardQuery.error)}
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void boardQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                </div>
            )}

            {boardQuery.isLoading && !boardQuery.data ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando FollowUp Odontológico...</span>
                </div>
            ) : isEmpty && hasActiveFilters ? (
                <EmptyState
                    icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum serviço encontrado"
                    description="Nenhum serviço corresponde aos filtros informados. Ajuste ou limpe os filtros para ver todos os serviços."
                    action={
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setFilters({})}
                        >
                            Limpar filtros
                        </Button>
                    }
                />
            ) : (
                <FollowUpBoard
                    cases={cases}
                    canManage={canManage}
                    movingCaseId={movingCaseId}
                    onMoveCase={(caseId, stage) => void handleMoveCase(caseId, stage)}
                    onOpenCase={(caseId) => setSelectedCaseId(caseId)}
                />
            )}

            {canManage && isEmpty && !hasActiveFilters && (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                    Use o botão <strong>Novo serviço</strong> para cadastrar o primeiro serviço
                    odontológico no FollowUp.
                </p>
            )}

            <CreateFollowUpModal
                open={createOpen}
                options={optionsQuery.data}
                onClose={() => setCreateOpen(false)}
                onCreated={handleCreated}
            />

            <FollowUpCatalogsModal
                open={catalogsOpen}
                options={optionsQuery.data}
                onClose={() => setCatalogsOpen(false)}
            />

            <FollowUpDetailDrawer
                key={selectedCaseId ?? 'closed'}
                caseId={selectedCaseId}
                options={optionsQuery.data}
                canManage={canManage}
                onClose={() => setSelectedCaseId(null)}
            />

            <FollowUpStageDatesModal
                open={stageDatesModal !== null}
                stage={stageDatesModal?.stage ?? 'sent'}
                initialSentDate={stageDatesModal?.sentDate ?? null}
                initialDeliveryDueDate={stageDatesModal?.deliveryDueDate ?? null}
                isSubmitting={stageDatesModal !== null && movingCaseId === stageDatesModal.caseId}
                errorMessage={stageDatesError}
                onClose={() => {
                    if (movingCaseId) return;
                    setStageDatesModal(null);
                    setStageDatesError(null);
                }}
                onConfirm={(dates) => void handleConfirmStageDates(dates)}
            />
        </div>
    );
}
