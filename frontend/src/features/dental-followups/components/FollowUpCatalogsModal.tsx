import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatPhoneMask } from '@/shared/utils/masks';
import { ExternalLink, FlaskConical, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
    useCreateDentalLabel,
    useCreateDentalLaboratory,
    useDeleteDentalLabel,
    useDeleteDentalLaboratory,
    useUpdateDentalLabel,
    useUpdateDentalLaboratory,
} from '../api/dentalFollowupsApi';
import { getLaboratoryWhatsAppUrl } from '../constants';
import type { DentalFollowupOptions } from '../types';

type CatalogTab = 'labels' | 'laboratories';

interface DeleteTarget {
    kind: 'label' | 'laboratory';
    id: string;
    name: string;
    usageCount: number;
}

interface FollowUpCatalogsModalProps {
    open: boolean;
    options: DentalFollowupOptions | undefined;
    onClose: () => void;
}

function CatalogContent({ options, onClose }: Omit<FollowUpCatalogsModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const createLabelMutation = useCreateDentalLabel();
    const updateLabelMutation = useUpdateDentalLabel();
    const deleteLabelMutation = useDeleteDentalLabel();
    const createLabMutation = useCreateDentalLaboratory();
    const updateLabMutation = useUpdateDentalLaboratory();
    const deleteLabMutation = useDeleteDentalLaboratory();

    const [activeTab, setActiveTab] = useState<CatalogTab>('labels');
    const [labelFormOpen, setLabelFormOpen] = useState(false);
    const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
    const [labelName, setLabelName] = useState('');
    const [labelColor, setLabelColor] = useState('#2563EB');
    const [labFormOpen, setLabFormOpen] = useState(false);
    const [editingLabId, setEditingLabId] = useState<string | null>(null);
    const [labName, setLabName] = useState('');
    const [labPhone, setLabPhone] = useState('');
    const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

    const labels = options?.labels ?? [];
    const laboratories = options?.laboratories ?? [];

    const resetLabelForm = () => {
        setLabelFormOpen(false);
        setEditingLabelId(null);
        setLabelName('');
        setLabelColor('#2563EB');
    };

    const resetLabForm = () => {
        setLabFormOpen(false);
        setEditingLabId(null);
        setLabName('');
        setLabPhone('');
    };

    const openNewLabel = () => {
        setEditingLabelId(null);
        setLabelName('');
        setLabelColor('#2563EB');
        setLabelFormOpen(true);
    };

    const openEditLabel = (label: { id: string; name: string; color: string }) => {
        setEditingLabelId(label.id);
        setLabelName(label.name);
        setLabelColor(label.color);
        setLabelFormOpen(true);
    };

    const handleSaveLabel = async (event: FormEvent) => {
        event.preventDefault();
        const trimmed = labelName.trim();
        if (trimmed.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres para o rótulo.',
            });
            return;
        }
        try {
            if (editingLabelId) {
                await updateLabelMutation.mutateAsync({
                    id: editingLabelId,
                    payload: { name: trimmed, color: labelColor },
                });
                addToast({
                    variant: 'success',
                    title: 'Rótulo atualizado',
                    description: `"${trimmed}" foi atualizado.`,
                });
            } else {
                await createLabelMutation.mutateAsync({ name: trimmed, color: labelColor });
                addToast({
                    variant: 'success',
                    title: 'Rótulo criado',
                    description: `"${trimmed}" foi adicionado.`,
                });
            }
            resetLabelForm();
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o rótulo',
                description: getApiErrorMessage(error),
            });
        }
    };

    const openNewLab = () => {
        setEditingLabId(null);
        setLabName('');
        setLabPhone('');
        setLabFormOpen(true);
    };

    const openEditLab = (lab: { id: string; name: string; whatsappPhone: string }) => {
        setEditingLabId(lab.id);
        setLabName(lab.name);
        setLabPhone(formatPhoneMask(lab.whatsappPhone));
        setLabFormOpen(true);
    };

    const handleSaveLab = async (event: FormEvent) => {
        event.preventDefault();
        const trimmed = labName.trim();
        if (trimmed.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres para o laboratório.',
            });
            return;
        }
        try {
            if (editingLabId) {
                await updateLabMutation.mutateAsync({
                    id: editingLabId,
                    payload: { name: trimmed, whatsappPhone: labPhone },
                });
                addToast({
                    variant: 'success',
                    title: 'Laboratório atualizado',
                    description: `"${trimmed}" foi atualizado.`,
                });
            } else {
                await createLabMutation.mutateAsync({
                    name: trimmed,
                    whatsappPhone: labPhone,
                });
                addToast({
                    variant: 'success',
                    title: 'Laboratório cadastrado',
                    description: `"${trimmed}" foi adicionado.`,
                });
            }
            resetLabForm();
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o laboratório',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            if (deleteTarget.kind === 'label') {
                await deleteLabelMutation.mutateAsync(deleteTarget.id);
            } else {
                await deleteLabMutation.mutateAsync(deleteTarget.id);
            }
            addToast({
                variant: 'success',
                title: deleteTarget.kind === 'label' ? 'Rótulo excluído' : 'Laboratório excluído',
                description: `"${deleteTarget.name}" foi removido.`,
            });
            setDeleteTarget(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSavingLabel = createLabelMutation.isPending || updateLabelMutation.isPending;
    const isSavingLab = createLabMutation.isPending || updateLabMutation.isPending;
    const isDeleting = deleteLabelMutation.isPending || deleteLabMutation.isPending;

    return (
        <div className="space-y-4">
            <nav
                role="tablist"
                aria-label="Catálogos do FollowUp"
                className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'labels'}
                    onClick={() => setActiveTab('labels')}
                    className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                        activeTab === 'labels'
                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                    )}
                >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    Rótulos
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'laboratories'}
                    onClick={() => setActiveTab('laboratories')}
                    className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                        activeTab === 'laboratories'
                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                    )}
                >
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    Laboratórios
                </button>
            </nav>

            {activeTab === 'labels' ? (
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Rótulos ajudam a identificar serviços no quadro.
                        </p>
                        {!labelFormOpen && (
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={openNewLabel}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Novo rótulo
                            </Button>
                        )}
                    </div>

                    {labelFormOpen && (
                        <form
                            onSubmit={(e) => void handleSaveLabel(e)}
                            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-end dark:border-slate-800 dark:bg-slate-950/30"
                        >
                            <div className="min-w-0 flex-1">
                                <Input
                                    label="Nome do rótulo"
                                    value={labelName}
                                    maxLength={60}
                                    placeholder="Ex.: Urgente"
                                    onChange={(event) => setLabelName(event.target.value)}
                                />
                            </div>
                            <div>
                                <p className="mb-1.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Cor
                                </p>
                                <input
                                    type="color"
                                    aria-label="Cor do rótulo"
                                    value={labelColor}
                                    onChange={(event) => setLabelColor(event.target.value)}
                                    className="h-11 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                                />
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={resetLabelForm}
                                    disabled={isSavingLabel}
                                >
                                    Cancelar
                                </Button>
                                <Button type="submit" size="sm" loading={isSavingLabel}>
                                    {editingLabelId ? 'Salvar' : 'Criar'}
                                </Button>
                            </div>
                        </form>
                    )}

                    {labels.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                            Nenhum rótulo cadastrado.
                        </p>
                    ) : (
                        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                            {labels.map((label) => (
                                <li
                                    key={label.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                                >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <span
                                            className="h-4 w-4 shrink-0 rounded-full border border-slate-200"
                                            style={{ backgroundColor: label.color }}
                                            aria-hidden="true"
                                        />
                                        <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                            {label.name}
                                        </span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400">
                                            ({label.usageCount ?? 0}{' '}
                                            {(label.usageCount ?? 0) === 1 ? 'serviço' : 'serviços'}
                                            )
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => openEditLabel(label)}
                                            leftIcon={
                                                <Pencil
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                        >
                                            Editar
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                                            onClick={() =>
                                                setDeleteTarget({
                                                    kind: 'label',
                                                    id: label.id,
                                                    name: label.name,
                                                    usageCount: label.usageCount ?? 0,
                                                })
                                            }
                                            leftIcon={
                                                <Trash2
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                        >
                                            Excluir
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Laboratórios parceiros usados nos serviços.
                        </p>
                        {!labFormOpen && (
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={openNewLab}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Novo laboratório
                            </Button>
                        )}
                    </div>

                    {labFormOpen && (
                        <form
                            onSubmit={(e) => void handleSaveLab(e)}
                            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-end dark:border-slate-800 dark:bg-slate-950/30"
                        >
                            <div className="min-w-0 flex-1">
                                <Input
                                    label="Nome do laboratório"
                                    value={labName}
                                    maxLength={120}
                                    placeholder="Ex.: Lab Prótese Sorriso"
                                    onChange={(event) => setLabName(event.target.value)}
                                />
                            </div>
                            <div className="min-w-0 flex-1">
                                <Input
                                    label="WhatsApp"
                                    value={labPhone}
                                    maxLength={30}
                                    placeholder="(11) 99999-9999"
                                    onChange={(event) =>
                                        setLabPhone(formatPhoneMask(event.target.value))
                                    }
                                />
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={resetLabForm}
                                    disabled={isSavingLab}
                                >
                                    Cancelar
                                </Button>
                                <Button type="submit" size="sm" loading={isSavingLab}>
                                    {editingLabId ? 'Salvar' : 'Cadastrar'}
                                </Button>
                            </div>
                        </form>
                    )}

                    {laboratories.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                            Nenhum laboratório cadastrado.
                        </p>
                    ) : (
                        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                            {laboratories.map((lab) => {
                                const whatsappUrl = getLaboratoryWhatsAppUrl(lab.whatsappPhone);
                                return (
                                    <li
                                        key={lab.id}
                                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                                {lab.name}
                                            </p>
                                            <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                                <span>{formatPhoneMask(lab.whatsappPhone)}</span>
                                                {whatsappUrl && (
                                                    <a
                                                        href={whatsappUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-300"
                                                    >
                                                        <ExternalLink
                                                            className="h-3 w-3"
                                                            aria-hidden="true"
                                                        />
                                                        WhatsApp
                                                    </a>
                                                )}
                                                <span>
                                                    · {lab.usageCount ?? 0}{' '}
                                                    {(lab.usageCount ?? 0) === 1
                                                        ? 'serviço'
                                                        : 'serviços'}
                                                </span>
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => openEditLab(lab)}
                                                leftIcon={
                                                    <Pencil
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                Editar
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                                                onClick={() =>
                                                    setDeleteTarget({
                                                        kind: 'laboratory',
                                                        id: lab.id,
                                                        name: lab.name,
                                                        usageCount: lab.usageCount ?? 0,
                                                    })
                                                }
                                                leftIcon={
                                                    <Trash2
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                Excluir
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}

            <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={onClose}>
                    Fechar
                </Button>
            </div>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => void handleConfirmDelete()}
                title={deleteTarget?.kind === 'label' ? 'Excluir rótulo?' : 'Excluir laboratório?'}
                description={
                    deleteTarget
                        ? deleteTarget.usageCount > 0
                            ? `"${deleteTarget.name}" está em ${deleteTarget.usageCount} ${deleteTarget.usageCount === 1 ? 'serviço' : 'serviços'}. Ao excluir, ${deleteTarget.usageCount === 1 ? 'ele ficará sem esse vínculo' : 'eles ficarão sem esse vínculo'} e o histórico será atualizado.`
                            : `"${deleteTarget.name}" será excluído definitivamente.`
                        : ''
                }
                confirmLabel="Excluir"
                cancelLabel="Cancelar"
                variant="danger"
                loading={isDeleting}
            />
        </div>
    );
}

export function FollowUpCatalogsModal({ open, options, onClose }: FollowUpCatalogsModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Rótulos e laboratórios"
            description="Cadastre, edite ou exclua os rótulos e laboratórios usados no FollowUp Odontológico."
            size="lg"
        >
            {open && <CatalogContent options={options} onClose={onClose} />}
        </Modal>
    );
}
