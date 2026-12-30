import { buildRoute } from '@/app/router/routeMeta';
import { useCurrentUser, useMyDepartments } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    fetchPatientDocumentForPrint,
    useDeletePatientDocument,
    usePatientDocuments,
} from '@/features/patients/api/patientDocumentsApi';
import { PatientDocumentCard } from '@/features/patients/components/documents/PatientDocumentCard';
import { PatientDocumentFormModal } from '@/features/patients/components/documents/PatientDocumentFormModal';
import { PrescriptionPrintModal } from '@/features/patients/components/documents/PrescriptionPrintModal';
import { PatientRecordPageHeader } from '@/features/patients/components/PatientRecordPageHeader';
import { DocumentSignatureModal } from '@/features/patients/components/signatures/DocumentSignatureModal';
import {
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    isDocumentEligibleForSignature,
    isSignatureBlockingDeletion,
} from '@/features/patients/utils/documentSignatures';
import type { ApiPatientDocument } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    PATIENT_DOCUMENT_TYPE_LIST,
    resolveDocumentMetaFromSlug,
} from '@/features/patients/utils/patientDocuments';
import {
    printPatientDocument,
    type PatientDocumentPrintFormat,
} from '@/features/patients/utils/printPatientDocument';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { FileText, Loader2, Plus, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { usePatientRecordContext } from './patientRecordContext';

export function PatientDocumentsTab() {
    const { documentSlug } = useParams<{ documentSlug?: string }>();
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { patient, canUpdateClinical } = usePatientRecordContext();
    const { data: currentUser } = useCurrentUser();
    const { can } = useMyPermissions();
    const isSuperAdmin = can(PERMISSIONS.ALL);
    const canDeleteSigned = isSuperAdmin || can(PERMISSIONS.MEDICAL_RECORDS_DELETE_SIGNED);

    const activeMeta = resolveDocumentMetaFromSlug(documentSlug);
    const [searchQuery, setSearchQuery] = useState('');
    const [page, setPage] = useState(1);
    const debouncedSearch = useDebounce(searchQuery.trim(), 250);

    const [formOpen, setFormOpen] = useState(false);
    const [editingDocument, setEditingDocument] = useState<ApiPatientDocument | null>(null);
    const [deletingDocument, setDeletingDocument] = useState<ApiPatientDocument | null>(null);
    const [signingDocument, setSigningDocument] = useState<ApiPatientDocument | null>(null);
    const [printingDocumentId, setPrintingDocumentId] = useState<string | null>(null);
    const [printOptionsDocument, setPrintOptionsDocument] = useState<ApiPatientDocument | null>(
        null,
    );
    const [printingFormat, setPrintingFormat] = useState<PatientDocumentPrintFormat | null>(
        null,
    );

    const { data: myDepartments = [] } = useMyDepartments(canUpdateClinical);
    const deleteMutation = useDeletePatientDocument(patient.id);

    const { data, isLoading, isFetching, isError, error, refetch } = usePatientDocuments(
        patient.id,
        {
            type: activeMeta.type,
            search: debouncedSearch || undefined,
            page,
            limit: 20,
        },
    );

    const documents = data?.documents ?? [];
    const totalPages = data?.meta.totalPages ?? 1;
    const countsByType = data?.meta.countsByType;
    const patientDisplayName = getPatientDisplayName(patient);

    const handlePrintDocument = async (
        doc: ApiPatientDocument,
        format?: PatientDocumentPrintFormat,
    ) => {
        if (printingDocumentId !== null) return;
        if (doc.type === 'prescription' && !format) {
            setPrintOptionsDocument(doc);
            return;
        }
        const effectiveFormat: PatientDocumentPrintFormat =
            doc.type === 'prescription' ? (format ?? 'a4') : 'a4';
        setPrintingDocumentId(doc.id);
        if (doc.type === 'prescription') {
            setPrintingFormat(effectiveFormat);
        }
        try {
            const printable = await fetchPatientDocumentForPrint(patient.id, doc.id);
            await printPatientDocument(patient, printable, { format: effectiveFormat });
            if (doc.type === 'prescription') {
                setPrintOptionsDocument(null);
            }
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir o documento',
                description:
                    err instanceof Error && !('response' in err)
                        ? err.message
                        : getApiErrorMessage(err),
            });
        } finally {
            setPrintingDocumentId(null);
            setPrintingFormat(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingDocument) return;
        try {
            await deleteMutation.mutateAsync(deletingDocument.id);
            addToast({
                variant: 'info',
                title: 'Documento excluído',
                description: `${deletingDocument.title} foi removido do prontuário.`,
            });
            setDeletingDocument(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o documento',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={FileText}
                title={activeMeta.pluralLabel}
                countLabel={
                    data?.meta.total && data.meta.total > 0
                        ? `${data.meta.total} ${data.meta.total === 1 ? 'documento' : 'documentos'}`
                        : undefined
                }
                description={activeMeta.description}
                titleAdornment={
                    isFetching && !isLoading ? (
                        <Loader2
                            className="h-4 w-4 animate-spin text-brand-500"
                            aria-label="Atualizando documentos"
                        />
                    ) : undefined
                }
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isFetching}
                            leftIcon={
                                <RefreshCw
                                    className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
                                    aria-hidden="true"
                                />
                            }
                            onClick={() => void refetch()}
                        >
                            Atualizar
                        </Button>
                        {canUpdateClinical && (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => {
                                    setEditingDocument(null);
                                    setFormOpen(true);
                                }}
                            >
                                {activeMeta.createLabel}
                            </Button>
                        )}
                    </>
                }
            />

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/40">
                    <div
                        role="tablist"
                        aria-label="Tipo de documento"
                        className="flex flex-wrap gap-1.5"
                    >
                        {PATIENT_DOCUMENT_TYPE_LIST.map((item) => {
                            const active = item.type === activeMeta.type;
                            const count = countsByType ? (countsByType[item.type] ?? 0) : 0;
                            return (
                                <button
                                    key={item.type}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => {
                                        setPage(1);
                                        void navigate(
                                            buildRoute('patientRecordDocuments', {
                                                patientId: patient.id,
                                                documentSlug: item.slug,
                                            }),
                                        );
                                    }}
                                    className={cn(
                                        'inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        active
                                            ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                            : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span>{item.navLabel}</span>
                                    <span
                                        className={cn(
                                            'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                            active
                                                ? 'bg-brand-700 text-white dark:bg-brand-500'
                                                : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                        )}
                                    >
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="relative w-full lg:w-72 shrink-0">
                        <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Buscar por título ou profissional..."
                            aria-label="Buscar documentos"
                            className="w-full min-h-9.5 rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-8 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:bg-white focus:border-brand-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950 dark:focus:border-brand-400"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setPage(1);
                                }}
                                aria-label="Limpar busca"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando documentos...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os documentos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : documents.length === 0 ? (
                <EmptyState
                    icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                    title={
                        debouncedSearch
                            ? 'Nenhum documento encontrado para a busca'
                            : `Nenhum registro em ${activeMeta.pluralLabel}`
                    }
                    description={
                        debouncedSearch
                            ? 'Tente outro termo ou limpe o filtro de busca.'
                            : `Emita o primeiro documento de ${activeMeta.singularLabel.toLowerCase()} para ${patientDisplayName} com impressão direta em PDF.`
                    }
                    action={
                        debouncedSearch ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchQuery('');
                                    setPage(1);
                                }}
                            >
                                Limpar busca
                            </Button>
                        ) : canUpdateClinical ? (
                            <Button
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => {
                                    setEditingDocument(null);
                                    setFormOpen(true);
                                }}
                            >
                                {activeMeta.createLabel}
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="space-y-3">
                    {documents.map((doc) => {
                        const isOwner = Boolean(
                            currentUser?.id && doc.professional.id === currentUser.id,
                        );
                        const canMutate = canUpdateClinical && (isSuperAdmin || isOwner);
                        return (
                            <PatientDocumentCard
                                key={doc.id}
                                document={doc}
                                canEdit={canMutate}
                                canDelete={canMutate}
                                canDeleteSigned={canDeleteSigned}
                                canSign={canUpdateClinical && isDocumentEligibleForSignature(doc)}
                                isPrinting={printingDocumentId === doc.id}
                                disableActions={
                                    printingDocumentId !== null || deleteMutation.isPending
                                }
                                onPrint={(target) => void handlePrintDocument(target)}
                                onEdit={(target) => {
                                    setEditingDocument(target);
                                    setFormOpen(true);
                                }}
                                onDelete={(target) => setDeletingDocument(target)}
                                onSign={(target) => setSigningDocument(target)}
                            />
                        );
                    })}
                    <Pagination
                        page={page}
                        totalPages={totalPages}
                        onPageChange={setPage}
                        ariaLabel="Paginação de documentos"
                        disabled={isFetching}
                    />
                </div>
            )}

            <PatientDocumentFormModal
                open={formOpen}
                patientId={patient.id}
                patientName={patientDisplayName}
                documentType={activeMeta.type}
                editingDocument={editingDocument}
                departments={myDepartments}
                onClose={() => {
                    setFormOpen(false);
                    setEditingDocument(null);
                }}
                onSavedAndPrint={(saved) => handlePrintDocument(saved)}
            />

            <PrescriptionPrintModal
                open={printOptionsDocument !== null}
                documentTitle={printOptionsDocument?.title ?? ''}
                printingFormat={printingFormat}
                onClose={() => {
                    if (printingFormat === null) {
                        setPrintOptionsDocument(null);
                    }
                }}
                onSelect={(format) => {
                    if (printOptionsDocument) {
                        void handlePrintDocument(printOptionsDocument, format);
                    }
                }}
            />

            <DocumentSignatureModal
                key={signingDocument ? `signature:${signingDocument.id}` : 'signature:closed'}
                open={signingDocument !== null}
                onClose={() => setSigningDocument(null)}
                target={
                    signingDocument
                        ? {
                              patientId: patient.id,
                              kind: 'document',
                              targetId: signingDocument.id,
                          }
                        : null
                }
                title={signingDocument?.title ?? ''}
                initialSignature={signingDocument?.signature ?? null}
                canManage={canUpdateClinical}
                variant="document"
            />

            <ConfirmDialog
                open={deletingDocument !== null}
                onClose={() => setDeletingDocument(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir documento?"
                description={
                    deletingDocument
                        ? `Deseja remover "${deletingDocument.title}" do prontuário de ${patientDisplayName}? Esta ação será registrada na trilha de auditoria.`
                        : undefined
                }
                confirmLabel="Excluir documento"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                {deletingDocument?.signature &&
                    isSignatureBlockingDeletion(deletingDocument.signature.status) && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                            Este documento possui assinatura digital (
                            {DOCUMENT_SIGNATURE_STATUS_LABELS[deletingDocument.signature.status]}).
                            A exclusão removerá o documento, a solicitação de assinatura e os
                            arquivos assinados vinculados.
                        </p>
                    )}
            </ConfirmDialog>
        </div>
    );
}
