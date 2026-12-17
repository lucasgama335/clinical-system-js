import { useCreateClinicalService, useUpdateClinicalService } from '../api/financialApi';
import type {
    ApiClinicalService,
    ApiLinkableProfessional,
    ClinicalServiceCategory,
} from '../types';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    centsToBrlInput,
    formatBrlCurrencyMask,
    parseInputToCents,
} from '../utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { Building2, FileText, Stethoscope } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ScopeLinksSelector } from './ScopeLinksSelector';

interface ClinicalServiceFormModalProps {
    open: boolean;
    onClose: () => void;
    editingService: ApiClinicalService | null;
    departments: readonly { id: string; name: string }[];
    professionals: readonly ApiLinkableProfessional[];
}

type ServiceModalTab = 'general' | 'links' | 'notes';

function ClinicalServiceFormContent({
    onClose,
    editingService,
    departments,
    professionals,
}: Omit<ClinicalServiceFormModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateClinicalService();
    const updateMutation = useUpdateClinicalService();

    const [activeTab, setActiveTab] = useState<ServiceModalTab>('general');
    const [name, setName] = useState(editingService?.name ?? '');
    const [category, setCategory] = useState<ClinicalServiceCategory>(
        editingService?.category ?? 'consultation',
    );
    const [departmentIds, setDepartmentIds] = useState<string[]>(() => {
        if (!editingService) return [];
        if (editingService.departments.length > 0) {
            return editingService.departments.map((d) => d.id);
        }
        return editingService.departmentId ? [editingService.departmentId] : [];
    });
    const [professionalIds, setProfessionalIds] = useState<string[]>(() =>
        editingService ? editingService.professionals.map((p) => p.id) : [],
    );
    const [durationRaw, setDurationRaw] = useState(
        editingService?.defaultDurationMinutes ? String(editingService.defaultDurationMinutes) : '',
    );
    const [cashPriceRaw, setCashPriceRaw] = useState(
        editingService ? centsToBrlInput(editingService.cashPriceCents) : '',
    );
    const [installmentPriceRaw, setInstallmentPriceRaw] = useState(
        editingService ? centsToBrlInput(editingService.installmentPriceCents) : '',
    );
    const [materialCostRaw, setMaterialCostRaw] = useState(
        editingService
            ? centsToBrlInput(editingService.defaultMaterialCostCents)
            : centsToBrlInput(0),
    );
    const [isActive, setIsActive] = useState(editingService?.isActive ?? true);
    const [notes, setNotes] = useState(editingService?.notes ?? '');
    const [formError, setFormError] = useState<string | null>(null);

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const totalLinksCount = departmentIds.length + professionalIds.length;

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setFormError(null);

        const sanitizedName = capitalizeWords(name);
        if (sanitizedName.length < 2) {
            setActiveTab('general');
            setFormError('Informe um nome com ao menos 2 caracteres.');
            return;
        }

        const cashPriceCents = parseInputToCents(cashPriceRaw);
        if (cashPriceCents === null) {
            setActiveTab('general');
            setFormError('Informe um valor à vista válido (ex.: R$ 150,00).');
            return;
        }

        const installmentPriceCents = parseInputToCents(installmentPriceRaw);
        if (installmentPriceCents === null) {
            setActiveTab('general');
            setFormError('Informe um valor a prazo válido (ex.: R$ 170,00).');
            return;
        }

        const materialCostCents =
            materialCostRaw.trim() === '' ? 0 : parseInputToCents(materialCostRaw);
        if (materialCostCents === null) {
            setActiveTab('general');
            setFormError('Informe um custo de material válido (ex.: R$ 0,00).');
            return;
        }

        let defaultDurationMinutes: number | null = null;
        if (durationRaw.trim() !== '') {
            const parsedDuration = Number(durationRaw.trim());
            if (!Number.isInteger(parsedDuration) || parsedDuration < 5 || parsedDuration > 720) {
                setActiveTab('general');
                setFormError('A duração padrão deve ser um número inteiro entre 5 e 720 minutos.');
                return;
            }
            defaultDurationMinutes = parsedDuration;
        }

        const payload = {
            name: sanitizedName,
            category,
            departmentIds,
            professionalIds,
            defaultDurationMinutes,
            cashPriceCents,
            installmentPriceCents,
            defaultMaterialCostCents: materialCostCents,
            isActive,
            notes: notes.trim() || null,
        };

        try {
            if (editingService) {
                await updateMutation.mutateAsync({
                    serviceId: editingService.id,
                    payload: {
                        ...payload,
                        expectedUpdatedAt: editingService.updatedAt,
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Serviço atualizado',
                    description: `${sanitizedName} foi atualizado no catálogo.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Serviço cadastrado',
                    description: `${sanitizedName} foi adicionado ao catálogo.`,
                });
            }
            onClose();
        } catch (err) {
            setFormError(getApiErrorMessage(err));
        }
    };

    return (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {formError && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                    {formError}
                </div>
            )}

            <nav
                role="tablist"
                aria-label="Seções do serviço clínico"
                className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'general'}
                    onClick={() => setActiveTab('general')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'general'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dados e Preços</span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'links'}
                    onClick={() => setActiveTab('links')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'links'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Vínculos</span>
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {totalLinksCount > 0 ? totalLinksCount : 'Geral'}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'notes'}
                    onClick={() => setActiveTab('notes')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'notes'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Observações e Status</span>
                    {!isActive && (
                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium leading-none text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Inativo
                        </span>
                    )}
                </button>
            </nav>

            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'general' && 'hidden')}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                    <div className="sm:col-span-2">
                        <Input
                            id="service-name"
                            label="Nome do serviço"
                            requiredMark
                            placeholder="Ex.: Consulta Médica, Sessão De Fisioterapia, Bioimpedância"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onBlur={() => {
                                if (name.trim()) {
                                    setName(capitalizeWords(name));
                                }
                            }}
                        />
                    </div>

                    <Select
                        id="service-category"
                        label="Categoria"
                        requiredMark
                        value={category}
                        onChange={(e) => setCategory(e.target.value as ClinicalServiceCategory)}
                    >
                        {Object.entries(CLINICAL_SERVICE_CATEGORY_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>

                    <Input
                        id="service-duration"
                        label="Duração padrão (min)"
                        type="number"
                        min={5}
                        max={720}
                        placeholder="Ex.: 30"
                        value={durationRaw}
                        onChange={(e) => setDurationRaw(e.target.value)}
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                    <Input
                        id="service-cash-price"
                        label="Valor à vista (R$)"
                        requiredMark
                        inputMode="numeric"
                        placeholder="R$ 0,00"
                        value={cashPriceRaw}
                        onChange={(e) =>
                            setCashPriceRaw((prev) => formatBrlCurrencyMask(e.target.value, prev))
                        }
                    />

                    <Input
                        id="service-installment-price"
                        label="Valor a prazo (R$)"
                        requiredMark
                        inputMode="numeric"
                        placeholder="R$ 0,00"
                        value={installmentPriceRaw}
                        onChange={(e) =>
                            setInstallmentPriceRaw((prev) =>
                                formatBrlCurrencyMask(e.target.value, prev),
                            )
                        }
                        labelAction={
                            <button
                                type="button"
                                onClick={() => setInstallmentPriceRaw(cashPriceRaw)}
                                className="text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 cursor-pointer"
                            >
                                Copiar à vista
                            </button>
                        }
                    />

                    <Input
                        id="service-material-cost"
                        label="Custo padrão material (R$)"
                        inputMode="numeric"
                        placeholder="R$ 0,00"
                        helperText="Deduzido antes do repasse."
                        value={materialCostRaw}
                        onChange={(e) =>
                            setMaterialCostRaw((prev) =>
                                formatBrlCurrencyMask(e.target.value, prev),
                            )
                        }
                    />
                </div>
            </div>

            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'links' && 'hidden')}>
                <ScopeLinksSelector
                    departments={departments}
                    professionals={professionals}
                    selectedDepartmentIds={departmentIds}
                    selectedProfessionalIds={professionalIds}
                    onChangeDepartments={setDepartmentIds}
                    onChangeProfessionals={setProfessionalIds}
                    entityLabel="serviço"
                />
            </div>

            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'notes' && 'hidden')}>
                <Textarea
                    id="service-notes"
                    label="Observações internas"
                    rows={4}
                    maxLength={500}
                    placeholder="Detalhes sobre preparo, materiais inclusos ou regras de cobrança..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                />

                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Serviço ativo no catálogo
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Serviços inativos não aparecem para novos agendamentos ou lançamentos.
                        </p>
                    </div>
                    <Switch
                        id="service-is-active"
                        checked={isActive}
                        onChange={setIsActive}
                        ariaLabel="Serviço ativo no catálogo"
                    />
                </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
                    Cancelar
                </Button>
                <Button type="submit" variant="primary" loading={isSubmitting}>
                    {editingService ? 'Salvar alterações' : 'Cadastrar serviço'}
                </Button>
            </div>
        </form>
    );
}

export function ClinicalServiceFormModal({
    open,
    onClose,
    editingService,
    departments,
    professionals,
}: ClinicalServiceFormModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={editingService ? 'Editar serviço clínico' : 'Novo serviço clínico'}
            description="Configure preços à vista, a prazo, custo padrão de material e vínculos."
        >
            <ClinicalServiceFormContent
                key={editingService ? `${editingService.id}:${editingService.updatedAt}` : 'new'}
                onClose={onClose}
                editingService={editingService}
                departments={departments}
                professionals={professionals}
            />
        </Modal>
    );
}
