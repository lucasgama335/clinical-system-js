import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    ChevronDown,
    ClipboardPlus,
    Eye,
    KeyRound,
    Loader2,
    Plus,
    Printer,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
    fetchPatientClinicalEvolutionForPrint,
    usePatientEvolutionAttendanceStatus,
} from '../api/clinicalEvolutionsApi';
import { ClinicalEvolutionCard } from '../components/clinical-evolutions/ClinicalEvolutionCard';
import { ClinicalEvolutionForm } from '../components/clinical-evolutions/ClinicalEvolutionForm';
import { ClinicalEvolutionsFilters } from '../components/clinical-evolutions/ClinicalEvolutionsFilters';
import { EvolutionGrantsModal } from '../components/clinical-evolutions/EvolutionGrantsModal';
import { DocumentSignatureModal } from '../components/signatures/DocumentSignatureModal';
import { PrintEvolutionsByAuthorModal } from '../components/clinical-evolutions/PrintEvolutionsByAuthorModal';
import { usePatientClinicalEvolutionsTab } from '../hooks/usePatientClinicalEvolutionsTab';
import type { ApiPatientClinicalEvolution } from '../types';
import { getPatientDisplayName } from '../utils/clinical';
import { CONSULTATION_TYPE_LABELS, VISIBILITY_SCOPE_LABELS } from '../utils/clinicalEvolutions';
import {
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    isSignatureBlockingDeletion,
} from '../utils/documentSignatures';
import { printClinicalEvolutions } from '../utils/printClinicalEvolutions';
import { usePatientRecordContext } from './patientRecordContext';
export function PatientClinicalEvolutionsTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canDeleteSigned = can(PERMISSIONS.MEDICAL_RECORDS_DELETE_SIGNED);
    const [printingEvolutionId, setPrintingEvolutionId] = useState<string | null>(null);
    const [signingEvolution, setSigningEvolution] = useState<ApiPatientClinicalEvolution | null>(
        null,
    );
    const [printByAuthorModalOpen, setPrintByAuthorModalOpen] = useState(false);
    const {
        patient,
        canViewEvolutions,
        canCreateEvolution,
        canCreateEvolutionOutsideAttendance,
        canUpdateOwnEvolution,
        canUpdateAllEvolutions,
        canDeleteOwnEvolution,
        canDeleteAllEvolutions,
        canManageEvolutionGrants,
        canUpdateClinical,
        evolutionVisibilityScope,
    } = usePatientRecordContext();
    const { data: attendanceStatus, isLoading: loadingAttendanceStatus } =
        usePatientEvolutionAttendanceStatus(
            patient.id,
            canCreateEvolution && !canCreateEvolutionOutsideAttendance,
        );
    const canCreateEvolutionNow =
        canCreateEvolution &&
        (canCreateEvolutionOutsideAttendance || Boolean(attendanceStatus?.canCreateNow));
    const blockedOutsideAttendance =
        canCreateEvolution &&
        !canCreateEvolutionOutsideAttendance &&
        !loadingAttendanceStatus &&
        !canCreateEvolutionNow;
    const createBlockedTooltip = blockedOutsideAttendance
        ? 'Disponível somente quando o paciente está marcado como "Em Atendimento" na sua agenda.'
        : undefined;
    const {
        currentUser,
        viewMode,
        setViewMode,
        grantsModalOpen,
        setGrantsModalOpen,
        editingEvolution,
        preparingEditId,
        reloadVersion,
        isReloadingLatest,
        deletingEvolution,
        setDeletingEvolution,
        filters,
        setFilters,
        resetFilters,
        showDateFilters,
        setShowDateFilters,
        isDateRangeInvalid,
        hasActiveFilters,
        evolutions,
        effectiveScope,
        hasActiveGrants,
        hasReadAccess,
        resolvedEvolutionDepartments,
        formDepartments,
        myDepartmentIds,
        filterDepartments,
        defaultDepartmentId,
        isLoading,
        isFetching,
        isFetchingNextPage,
        hasNextPage,
        fetchNextPage,
        isError,
        error,
        refetch,
        isDeleting,
        handleStartEdit,
        handleReloadLatest,
        handleConfirmDelete,
        handleCloseForm,
    } = usePatientClinicalEvolutionsTab({
        patientId: patient.id,
        canViewEvolutions,
        canCreateEvolution,
        canUpdateOwnEvolution,
        canUpdateAllEvolutions,
        canManageEvolutionGrants,
        evolutionVisibilityScope,
    });
    const emittedByName = currentUser
        ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
        : null;
    const handlePrintEvolution = async (evolution: ApiPatientClinicalEvolution) => {
        if (printingEvolutionId !== null) return;
        setPrintingEvolutionId(evolution.id);
        try {
            const freshEvolution = await fetchPatientClinicalEvolutionForPrint(
                patient.id,
                evolution.id,
            );
            await printClinicalEvolutions({
                patient,
                evolutions: [freshEvolution],
                title: 'Evolução Clínica (SOAP)',
                subtitle: `${CONSULTATION_TYPE_LABELS[freshEvolution.consultationType]} · ${formatDateTime(freshEvolution.occurredAt)}`,
                emittedByName,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir a evolução',
                description: getApiErrorMessage(
                    err,
                    'Ocorreu um erro ao preparar o documento para impressão.',
                ),
            });
        } finally {
            setPrintingEvolutionId(null);
        }
    };
    if (
        !isLoading &&
        !isError &&
        !canViewEvolutions &&
        !canCreateEvolution &&
        !canManageEvolutionGrants &&
        effectiveScope === 'none' &&
        !hasActiveGrants &&
        evolutions.length === 0
    ) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você precisa de permissão de visualização de evoluções clínicas ou de uma autorização de leitura ativa para acessar esta seção do prontuário."
            />
        );
    }
    if (viewMode === 'create' && canCreateEvolutionNow) {
        return (
            <ClinicalEvolutionForm
                key={`create:${patient.id}`}
                patientId={patient.id}
                currentUserId={currentUser?.id}
                existingEvolution={null}
                availableDepartments={formDepartments}
                defaultDepartmentId={defaultDepartmentId}
                isReloadingLatest={false}
                onReloadLatest={async () => undefined}
                onCancel={handleCloseForm}
                onSaved={handleCloseForm}
            />
        );
    }
    if (viewMode === 'edit' && editingEvolution) {
        return (
            <ClinicalEvolutionForm
                key={`edit:${editingEvolution.id}:${reloadVersion}`}
                patientId={patient.id}
                currentUserId={currentUser?.id}
                existingEvolution={editingEvolution}
                availableDepartments={formDepartments}
                isReloadingLatest={isReloadingLatest}
                onReloadLatest={handleReloadLatest}
                onCancel={handleCloseForm}
                onSaved={handleCloseForm}
            />
        );
    }
    const scopeCopy = VISIBILITY_SCOPE_LABELS[effectiveScope];
    const showExtendedFilters =
        effectiveScope === 'department' || effectiveScope === 'all' || hasActiveGrants;
    const isDeletingThirdParty = Boolean(
        deletingEvolution &&
        currentUser?.id &&
        deletingEvolution.author?.id &&
        deletingEvolution.author.id !== currentUser.id,
    );
    return (
        <div className="space-y-5">
            <header className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-linear-to-r from-brand-50/90 via-sky-50/50 to-transparent dark:from-brand-500/10 dark:via-sky-500/5"
                />
                <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                        <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm dark:bg-brand-500"
                            aria-hidden="true"
                        >
                            <ClipboardPlus className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <h2 className="font-display text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                                Evoluções clínicas (SOAP)
                            </h2>
                            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                Histórico de consultas, diagnósticos CID-10, sinais vitais e
                                condutas sob sigilo clínico.
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={isFetching && !isLoading && !isFetchingNextPage}
                            onClick={() => void refetch()}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="rounded-xl"
                        >
                            Atualizar
                        </Button>
                        {hasReadAccess && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={printingEvolutionId !== null}
                                onClick={() => setPrintByAuthorModalOpen(true)}
                                leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="rounded-xl"
                            >
                                Imprimir por profissional
                            </Button>
                        )}
                        {canManageEvolutionGrants && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setGrantsModalOpen(true)}
                                leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="rounded-xl"
                            >
                                Autorizações de leitura
                            </Button>
                        )}
                        {canCreateEvolution && (
                            <Button
                                type="button"
                                size="sm"
                                disabled={
                                    preparingEditId !== null ||
                                    (!canCreateEvolutionOutsideAttendance &&
                                        loadingAttendanceStatus) ||
                                    !canCreateEvolutionNow
                                }
                                title={createBlockedTooltip}
                                onClick={() => setViewMode('create')}
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                className="rounded-xl"
                            >
                                Nova evolução
                            </Button>
                        )}
                    </div>
                </div>
            </header>
            {blockedOutsideAttendance && (
                <div
                    role="status"
                    className="flex flex-col gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/85 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200"
                >
                    <div className="flex items-start gap-3">
                        <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                            aria-hidden="true"
                        >
                            <AlertTriangle className="h-4 w-4" />
                        </span>
                        <p className="pt-0.5 leading-relaxed">
                            Para registrar uma nova evolução clínica, o paciente precisa estar
                            marcado como <strong>Em Atendimento</strong> na sua agenda.
                        </p>
                    </div>
                    <Link
                        to={APP_ROUTES.appointments}
                        className="inline-flex shrink-0 items-center justify-center self-start rounded-xl border border-amber-300 bg-white/70 px-3 py-2 font-semibold text-amber-900 transition-colors hover:bg-white sm:self-auto dark:border-amber-700 dark:bg-slate-900/50 dark:text-amber-100 dark:hover:bg-slate-900"
                    >
                        Ir para Agenda
                    </Link>
                </div>
            )}
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                    aria-hidden="true"
                >
                    <Eye className="h-4 w-4" />
                </span>
                <p className="pt-0.5 leading-relaxed">
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        Escopo de visualização ({scopeCopy.label}
                        {hasActiveGrants ? ' + concessões ativas' : ''}):
                    </strong>{' '}
                    {scopeCopy.description}
                    {hasActiveGrants
                        ? ' Você também possui autorizações pontuais de leitura concedidas por um administrador (somente leitura).'
                        : ''}
                </p>
            </div>
            <ClinicalEvolutionsFilters
                filters={filters}
                setFilters={setFilters}
                onReset={resetFilters}
                hasActiveFilters={hasActiveFilters}
                showExtendedFilters={showExtendedFilters}
                filterDepartments={filterDepartments}
                showDateFilters={showDateFilters}
                onToggleDateFilters={() => setShowDateFilters((prev) => !prev)}
                isDateRangeInvalid={isDateRangeInvalid}
            />
            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200/80 bg-white py-16 text-sm text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando evoluções clínicas...</span>
                </div>
            ) : isError && evolutions.length === 0 ? (
                <EmptyState
                    icon={
                        <ShieldAlert
                            className="h-6 w-6 text-red-600 dark:text-red-400"
                            aria-hidden="true"
                        />
                    }
                    title="Não foi possível carregar as evoluções clínicas"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : !hasReadAccess && evolutions.length === 0 ? (
                <EmptyState
                    icon={<ClipboardPlus className="h-6 w-6" aria-hidden="true" />}
                    title="Sem permissão de leitura do histórico clínico"
                    description="Seu perfil não permite visualizar evoluções anteriores neste escopo, mas você pode executar as ações habilitadas acima."
                    action={
                        canCreateEvolution ? (
                            <Button
                                size="sm"
                                disabled={
                                    preparingEditId !== null ||
                                    (!canCreateEvolutionOutsideAttendance &&
                                        loadingAttendanceStatus) ||
                                    !canCreateEvolutionNow
                                }
                                title={createBlockedTooltip}
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setViewMode('create')}
                            >
                                Nova evolução
                            </Button>
                        ) : undefined
                    }
                />
            ) : evolutions.length === 0 ? (
                <EmptyState
                    icon={<ClipboardPlus className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasActiveFilters
                            ? 'Nenhuma evolução encontrada com os filtros atuais'
                            : 'Nenhuma evolução clínica registrada neste escopo'
                    }
                    description={
                        hasActiveFilters
                            ? 'Ajuste ou limpe os filtros para visualizar outras evoluções disponíveis.'
                            : 'Registre a primeira evolução SOAP deste paciente para iniciar o histórico clínico.'
                    }
                    action={
                        hasActiveFilters ? (
                            <Button variant="secondary" size="sm" onClick={resetFilters}>
                                Limpar filtros
                            </Button>
                        ) : canCreateEvolution ? (
                            <Button
                                size="sm"
                                disabled={preparingEditId !== null}
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setViewMode('create')}
                            >
                                Nova evolução
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="space-y-4">
                        {evolutions.map((evolution, index) => {
                            const isOwn = Boolean(
                                currentUser?.id && evolution.author?.id === currentUser.id,
                            );
                            const isWithinStaticReadScope =
                                effectiveScope === 'all' ||
                                (effectiveScope === 'department' &&
                                    (isOwn ||
                                        Boolean(
                                            evolution.department?.id &&
                                            myDepartmentIds.has(evolution.department.id),
                                        ))) ||
                                (effectiveScope === 'own' && isOwn);
                            const canEdit =
                                isWithinStaticReadScope &&
                                (canUpdateAllEvolutions || (canUpdateOwnEvolution && isOwn));
                            const canDelete =
                                isWithinStaticReadScope &&
                                (canDeleteAllEvolutions || (canDeleteOwnEvolution && isOwn));
                            return (
                                <ClinicalEvolutionCard
                                    key={evolution.id}
                                    evolution={evolution}
                                    isOwn={isOwn}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    canDeleteSigned={canDeleteSigned}
                                    defaultExpanded={index === 0}
                                    isPreparingEdit={preparingEditId === evolution.id}
                                    disableEdit={
                                        preparingEditId !== null && preparingEditId !== evolution.id
                                    }
                                    isPrinting={printingEvolutionId === evolution.id}
                                    disablePrint={
                                        printingEvolutionId !== null &&
                                        printingEvolutionId !== evolution.id
                                    }
                                    canSign={
                                        canUpdateClinical ||
                                        canUpdateAllEvolutions ||
                                        canCreateEvolution ||
                                        (canUpdateOwnEvolution && isOwn)
                                    }
                                    onPrint={(ev) => void handlePrintEvolution(ev)}
                                    onEdit={(ev) => void handleStartEdit(ev)}
                                    onDelete={setDeletingEvolution}
                                    onSign={setSigningEvolution}
                                />
                            );
                        })}
                    </div>
                    {isError && (
                        <div
                            role="alert"
                            className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
                        >
                            <span>
                                Não foi possível carregar mais evoluções:{' '}
                                {getApiErrorMessage(error)}
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void fetchNextPage()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    )}
                    <div className="flex flex-col items-center justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row dark:border-slate-800 dark:bg-slate-900">
                        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {hasNextPage
                                ? `Exibindo ${evolutions.length} evoluções. Há mais registros anteriores disponíveis.`
                                : `Exibindo todas as ${evolutions.length} ${evolutions.length === 1 ? 'evolução encontrada' : 'evoluções encontradas'}.`}
                        </p>
                        {hasNextPage && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isFetchingNextPage}
                                onClick={() => void fetchNextPage()}
                                rightIcon={<ChevronDown className="h-4 w-4" aria-hidden="true" />}
                            >
                                Carregar mais evoluções
                            </Button>
                        )}
                    </div>
                </>
            )}
            <PrintEvolutionsByAuthorModal
                open={printByAuthorModalOpen}
                patient={patient}
                currentUserId={currentUser?.id}
                emittedByName={emittedByName}
                onClose={() => setPrintByAuthorModalOpen(false)}
            />
            <DocumentSignatureModal
                key={signingEvolution ? `signature:${signingEvolution.id}` : 'signature:closed'}
                open={signingEvolution !== null}
                onClose={() => setSigningEvolution(null)}
                target={
                    signingEvolution
                        ? {
                              patientId: patient.id,
                              kind: 'evolution',
                              targetId: signingEvolution.id,
                          }
                        : null
                }
                title={`Evolução clínica — ${signingEvolution ? formatDateTime(signingEvolution.occurredAt, { withSeconds: false }) : ''}`}
                initialSignature={signingEvolution?.signature ?? null}
                canManage={
                    canUpdateClinical ||
                    canUpdateAllEvolutions ||
                    canCreateEvolution ||
                    canUpdateOwnEvolution
                }
                variant="evolution"
            />

            <EvolutionGrantsModal
                open={grantsModalOpen}
                patientId={patient.id}
                patientDisplayName={getPatientDisplayName(patient)}
                departments={resolvedEvolutionDepartments}
                onClose={() => setGrantsModalOpen(false)}
            />
            <ConfirmDialog
                open={Boolean(deletingEvolution)}
                onClose={() => setDeletingEvolution(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir evolução clínica"
                description="Esta ação remove permanentemente o registro SOAP e fica registrada na trilha de auditoria e na timeline."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={isDeleting}
            >
                {deletingEvolution && (
                    <div className="space-y-2">
                        <p>
                            Deseja excluir a evolução de{' '}
                            <strong className="font-semibold text-slate-900 dark:text-white">
                                {CONSULTATION_TYPE_LABELS[deletingEvolution.consultationType]}
                            </strong>{' '}
                            registrada em{' '}
                            <span className="font-mono tabular-nums">
                                {formatDateTime(deletingEvolution.occurredAt)}
                            </span>
                            ?
                        </p>
                        {isDeletingThirdParty && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                                Atenção: esta evolução pertence a{' '}
                                <strong>{deletingEvolution.author?.name}</strong>.
                            </p>
                        )}
                        {deletingEvolution.signature &&
                            isSignatureBlockingDeletion(deletingEvolution.signature.status) && (
                                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                                    Esta evolução possui assinatura digital (
                                    {
                                        DOCUMENT_SIGNATURE_STATUS_LABELS[
                                            deletingEvolution.signature.status
                                        ]
                                    }
                                    ). A exclusão removerá a evolução, a solicitação de assinatura e
                                    os arquivos assinados vinculados.
                                </p>
                            )}
                    </div>
                )}
            </ConfirmDialog>
        </div>
    );
}
