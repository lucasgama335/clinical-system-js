import {
    useDeletePrescriptionMedication,
    usePrescriptionMedications,
} from '@/features/patients/api/prescriptionMedicationsApi';
import type { SavedPrescriptionMedication } from '@/features/patients/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Modal } from '@/shared/components/ui/Modal';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Bookmark, Loader2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';

const PAGE_LIMIT = 10;

interface SavedMedicationsPickerModalProps {
    open: boolean;
    onClose: () => void;
    onAdd: (medications: SavedPrescriptionMedication[]) => void;
    maxSelectable: number;
}

function SavedMedicationsPickerContent({
    onClose,
    onAdd,
    maxSelectable,
}: Omit<SavedMedicationsPickerModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 300);
    const [selectedById, setSelectedById] = useState<Map<string, SavedPrescriptionMedication>>(
        new Map(),
    );
    const [deletingMedication, setDeletingMedication] =
        useState<SavedPrescriptionMedication | null>(null);
    const deleteMutation = useDeletePrescriptionMedication();

    const { data, isLoading, isFetching, isError, error, refetch } = usePrescriptionMedications(
        { page, limit: PAGE_LIMIT, search: debouncedSearch || undefined },
        true,
    );
    const medications = data?.medications ?? [];
    const meta = data?.meta;
    const selectedCount = selectedById.size;
    const limitReached = maxSelectable <= 0;
    const selectionLimitReached = selectedCount >= maxSelectable;

    const toggleMedication = (medication: SavedPrescriptionMedication) => {
        setSelectedById((current) => {
            const next = new Map(current);
            if (next.has(medication.id)) {
                next.delete(medication.id);
                return next;
            }
            if (maxSelectable <= 0 || next.size >= maxSelectable) {
                return current;
            }
            next.set(medication.id, medication);
            return next;
        });
    };

    const handleAdd = () => {
        if (selectedCount === 0) return;
        onAdd(Array.from(selectedById.values()));
        onClose();
    };

    const handleConfirmDelete = async () => {
        if (!deletingMedication) return;
        try {
            await deleteMutation.mutateAsync(deletingMedication.id);
            setSelectedById((current) => {
                if (!current.has(deletingMedication.id)) return current;
                const next = new Map(current);
                next.delete(deletingMedication.id);
                return next;
            });
            addToast({
                variant: 'success',
                title: 'Medicamento removido',
                description: `"${deletingMedication.medication} — ${deletingMedication.dosage}" não será mais sugerido nas próximas receitas.`,
            });
            if (medications.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            setDeletingMedication(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível remover o medicamento',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <div className="space-y-4">
            <SearchInput
                surface="subtle"
                placeholder="Buscar por medicamento, dosagem ou posologia..."
                aria-label="Buscar medicamentos salvos"
                loading={isFetching && !isLoading}
                value={search}
                onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                }}
            />

            {limitReached ? (
                <p
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                >
                    A receita já atingiu o limite de 30 medicamentos. Remova algum item da receita
                    para adicionar um medicamento salvo.
                </p>
            ) : (
                selectionLimitReached && (
                    <p
                        role="status"
                        className="rounded-xl border border-brand-200 bg-brand-50/60 px-3.5 py-2.5 text-xs font-medium text-brand-800 dark:border-brand-800/70 dark:bg-brand-950/30 dark:text-brand-200"
                    >
                        Você selecionou o limite de {maxSelectable}{' '}
                        {maxSelectable === 1 ? 'medicamento' : 'medicamentos'} que ainda cabem na
                        receita.
                    </p>
                )
            )}

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando medicamentos salvos...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar os medicamentos salvos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : medications.length === 0 ? (
                <EmptyState
                    icon={<Bookmark className="h-6 w-6" aria-hidden="true" />}
                    title={
                        debouncedSearch
                            ? 'Nenhum medicamento encontrado'
                            : 'Nenhum medicamento salvo ainda'
                    }
                    description={
                        debouncedSearch
                            ? 'Ajuste a busca para encontrar o medicamento desejado.'
                            : 'Preencha um medicamento no receituário e clique em Salvar para reutilizá-lo em futuras prescrições.'
                    }
                />
            ) : (
                <div className="space-y-2">
                    {medications.map((medication) => {
                        const selected = selectedById.has(medication.id);
                        const checkboxId = `saved-medication-${medication.id}`;
                        const summary = [medication.route, medication.frequency, medication.duration]
                            .filter(Boolean)
                            .join(' • ');
                        const details = [medication.quantity, medication.instructions]
                            .filter(Boolean)
                            .join(' • ');
                        return (
                            <article
                                key={medication.id}
                                className={cn(
                                    'rounded-xl border p-3.5 transition-colors',
                                    selected
                                        ? 'border-brand-300 bg-brand-50/50 dark:border-brand-700/70 dark:bg-brand-950/30'
                                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                                )}
                            >
                                <div className="flex items-start gap-3">
                                    <input
                                        id={checkboxId}
                                        type="checkbox"
                                        checked={selected}
                                        disabled={
                                            !selected && (limitReached || selectionLimitReached)
                                        }
                                        onChange={() => toggleMedication(medication)}
                                        className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-brand-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                    />
                                    <label
                                        htmlFor={checkboxId}
                                        className={cn(
                                            'min-w-0 flex-1 select-none',
                                            !selected &&
                                                (limitReached || selectionLimitReached)
                                                ? 'cursor-not-allowed opacity-70'
                                                : 'cursor-pointer',
                                        )}
                                    >
                                        <span className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {medication.medication}
                                            </span>
                                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300">
                                                {medication.dosage}
                                            </span>
                                        </span>
                                        {summary && (
                                            <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
                                                {summary}
                                            </span>
                                        )}
                                        {details && (
                                            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                                                {details}
                                            </span>
                                        )}
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setDeletingMedication(medication)}
                                        aria-label={`Remover ${medication.medication} dos medicamentos salvos`}
                                        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Remover</span>
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {meta && meta.totalPages > 1 && (
                <Pagination
                    page={meta.page}
                    totalPages={meta.totalPages}
                    onPageChange={setPage}
                    disabled={isFetching}
                    ariaLabel="Paginação dos medicamentos salvos"
                />
            )}

            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
                    {selectedCount > 0
                        ? `${selectedCount} ${selectedCount === 1 ? 'medicamento selecionado' : 'medicamentos selecionados'}`
                        : 'Selecione os medicamentos que deseja adicionar à receita.'}
                </p>
                <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        disabled={selectedCount === 0 || limitReached}
                        onClick={handleAdd}
                    >
                        {selectedCount > 0
                            ? `Adicionar selecionados (${selectedCount})`
                            : 'Adicionar selecionados'}
                    </Button>
                </div>
            </div>

            <ConfirmDialog
                open={deletingMedication !== null}
                onClose={() => setDeletingMedication(null)}
                onConfirm={() => void handleConfirmDelete()}
                title="Remover medicamento salvo?"
                description={
                    deletingMedication
                        ? `"${deletingMedication.medication} — ${deletingMedication.dosage}" deixará de aparecer em futuras prescrições. Receitas já emitidas não serão alteradas.`
                        : undefined
                }
                confirmLabel="Remover"
                loading={deleteMutation.isPending}
                variant="danger"
            />
        </div>
    );
}

export function SavedMedicationsPickerModal({
    open,
    onClose,
    onAdd,
    maxSelectable,
}: SavedMedicationsPickerModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Medicamentos salvos"
            description="Selecione medicamentos para adicionar à receita ou remova itens que não deseja mais reutilizar."
            size="lg"
        >
            {open && (
                <SavedMedicationsPickerContent
                    onClose={onClose}
                    onAdd={onAdd}
                    maxSelectable={maxSelectable}
                />
            )}
        </Modal>
    );
}
