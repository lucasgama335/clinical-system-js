import {
    fetchPatientClinicalEvolutionsByAuthorForPrint,
    usePatientClinicalEvolutionAuthors,
} from '@/features/patients/api/clinicalEvolutionsApi';
import type { ApiPatient } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import { printClinicalEvolutions } from '@/features/patients/utils/printClinicalEvolutions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { Loader2, Printer, ShieldAlert, Stethoscope } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

interface PrintEvolutionsByAuthorModalProps {
    open: boolean;
    patient: ApiPatient;
    currentUserId?: string;
    emittedByName?: string | null;
    onClose: () => void;
}
function PrintEvolutionsByAuthorModalContent({
    patient,
    currentUserId,
    emittedByName,
    onClose,
}: Omit<PrintEvolutionsByAuthorModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const [selectedAuthorOverride, setSelectedAuthorOverride] = useState<string | null>(null);
    const [authorSearch, setAuthorSearch] = useState('');
    const [isPrinting, setIsPrinting] = useState(false);
    const {
        data: authors = [],
        isLoading,
        isError,
        error,
        refetch,
    } = usePatientClinicalEvolutionAuthors(patient.id, true);
    const defaultAuthorId =
        (currentUserId && authors.some((a) => a.id === currentUserId) ? currentUserId : null) ??
        authors[0]?.id ??
        '';
    const selectedAuthorId =
        selectedAuthorOverride !== null && authors.some((a) => a.id === selectedAuthorOverride)
            ? selectedAuthorOverride
            : defaultAuthorId;
    const selectedAuthor = useMemo(
        () => authors.find((a) => a.id === selectedAuthorId) ?? null,
        [authors, selectedAuthorId],
    );

    const selectedAuthorOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!selectedAuthor) return null;
        return {
            id: selectedAuthor.id,
            label: selectedAuthor.name,
            badge: `${selectedAuthor.evolutionsCount} ${
                selectedAuthor.evolutionsCount === 1 ? 'evolução' : 'evoluções'
            }`,
        };
    }, [selectedAuthor]);

    const filteredAuthorOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(authorSearch);
        if (!needle) return [];
        return authors
            .filter((author) => normalizeTextForSearch(author.name).includes(needle))
            .map((author) => ({
                id: author.id,
                label: author.name,
                badge: `${author.evolutionsCount} ${
                    author.evolutionsCount === 1 ? 'evolução' : 'evoluções'
                }`,
            }));
    }, [authorSearch, authors]);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!selectedAuthorId || isPrinting) return;
        setIsPrinting(true);
        try {
            const response = await fetchPatientClinicalEvolutionsByAuthorForPrint(
                patient.id,
                selectedAuthorId,
            );
            await printClinicalEvolutions({
                patient,
                evolutions: response.evolutions,
                title: 'Histórico de Evoluções Clínicas',
                subtitle: `Profissional: ${response.author.name} · ${response.meta.total} ${response.meta.total === 1 ? 'evolução' : 'evoluções'}`,
                emittedByName,
                truncated: response.meta.truncated,
            });
            if (response.meta.truncated) {
                addToast({
                    variant: 'info',
                    title: 'Limite de impressão atingido',
                    description:
                        'Foram incluídas as 500 evoluções mais recentes deste profissional.',
                });
            }
            onClose();
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir as evoluções',
                description: getApiErrorMessage(
                    err,
                    'Ocorreu um erro ao preparar o documento para impressão.',
                ),
            });
        } finally {
            setIsPrinting(false);
        }
    };
    return (
        <Modal
            open
            onClose={() => {
                if (!isPrinting) onClose();
            }}
            dismissible={!isPrinting}
            title="Imprimir evoluções por profissional"
            description={`Selecione o profissional para imprimir todas as evoluções clínicas dele disponíveis no seu escopo para ${getPatientDisplayName(patient)}.`}
            size="sm"
        >
            {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando profissionais...</span>
                </div>
            ) : isError ? (
                <div
                    role="alert"
                    className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                >
                    <div className="flex items-center gap-2 font-semibold">
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Não foi possível carregar os profissionais</span>
                    </div>
                    <p>{getApiErrorMessage(error)}</p>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                            Fechar
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void refetch()}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                </div>
            ) : authors.length === 0 ? (
                <div className="space-y-4">
                    <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        Nenhuma evolução clínica disponível para impressão no seu escopo de acesso.
                    </p>
                    <div className="flex justify-end">
                        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                            Fechar
                        </Button>
                    </div>
                </div>
            ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
                    <div className="space-y-1.5">
                        <AsyncSearchCombobox
                            label="Profissional"
                            requiredMark
                            disabled={isPrinting}
                            minSearchLength={1}
                            searchValue={authorSearch}
                            onSearchChange={setAuthorSearch}
                            selectedOption={selectedAuthorOption}
                            onSelect={(option) => setSelectedAuthorOverride(option?.id ?? '')}
                            options={filteredAuthorOptions}
                            placeholder="Digite o nome do profissional..."
                            emptyMessage="Nenhum profissional encontrado."
                            icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
                        />
                        {selectedAuthor && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {selectedAuthor.evolutionsCount}{' '}
                                {selectedAuthor.evolutionsCount === 1
                                    ? 'evolução registrada'
                                    : 'evoluções registradas'}{' '}
                                neste prontuário.
                            </p>
                        )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        O documento será aberto no diálogo de impressão do navegador (também é
                        possível salvar como PDF) e a emissão ficará registrada na trilha de
                        auditoria LGPD.
                    </p>
                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isPrinting}
                            onClick={onClose}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            disabled={!selectedAuthorId}
                            loading={isPrinting}
                            leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Imprimir evoluções
                        </Button>
                    </div>
                </form>
            )}
        </Modal>
    );
}
export function PrintEvolutionsByAuthorModal({
    open,
    ...props
}: PrintEvolutionsByAuthorModalProps) {
    if (!open) return null;
    return <PrintEvolutionsByAuthorModalContent key={props.patient.id} {...props} />;
}
