import { useCreatePaymentMethod, useUpdatePaymentMethod } from '../api/financialApi';
import type {
    ApiLinkableProfessional,
    ApiPaymentMethod,
    FinancialPricingMode,
} from '../types';
import {
    PRICING_MODE_LABELS,
    bpsToPercentInput,
    formatPercentageMask,
    parseInputToBps,
} from '../utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Building2, CreditCard, Percent } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ScopeLinksSelector } from './ScopeLinksSelector';

interface PaymentMethodFormModalProps {
    open: boolean;
    onClose: () => void;
    editingMethod: ApiPaymentMethod | null;
    departments: readonly { id: string; name: string }[];
    professionals: readonly ApiLinkableProfessional[];
}

type PaymentMethodTab = 'general' | 'fees' | 'links';

function buildInitialFeesMap(method: ApiPaymentMethod | null): Record<number, string> {
    const map: Record<number, string> = {};
    const maxInst = method?.supportsInstallments ? method.maxInstallments : 1;
    for (let i = 1; i <= Math.max(12, maxInst); i++) {
        const found = method?.fees.find((f) => f.installments === i);
        map[i] = bpsToPercentInput(found ? found.feeBps : method?.defaultFeeBps ?? 0);
    }
    return map;
}

function PaymentMethodFormContent({
    onClose,
    editingMethod,
    departments,
    professionals,
}: Omit<PaymentMethodFormModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreatePaymentMethod();
    const updateMutation = useUpdatePaymentMethod();

    const [activeTab, setActiveTab] = useState<PaymentMethodTab>('general');
    const [name, setName] = useState(editingMethod?.name ?? '');
    const [pricingMode, setPricingMode] = useState<FinancialPricingMode>(
        editingMethod?.pricingMode ?? 'cash',
    );
    const [supportsInstallments, setSupportsInstallments] = useState(
        editingMethod?.supportsInstallments ?? false,
    );
    const [maxInstallments, setMaxInstallments] = useState(
        editingMethod?.supportsInstallments ? Math.max(2, editingMethod.maxInstallments) : 12,
    );
    const [feesInputByInstallment, setFeesInputByInstallment] = useState<Record<number, string>>(
        () => buildInitialFeesMap(editingMethod),
    );
    const [departmentIds, setDepartmentIds] = useState<string[]>(() =>
        editingMethod ? editingMethod.departments.map((d) => d.id) : [],
    );
    const [professionalIds, setProfessionalIds] = useState<string[]>(() =>
        editingMethod ? editingMethod.professionals.map((p) => p.id) : [],
    );
    const [isActive, setIsActive] = useState(editingMethod?.isActive ?? true);
    const [formError, setFormError] = useState<string | null>(null);

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    const effectiveMax = supportsInstallments ? Math.max(2, Math.min(24, maxInstallments)) : 1;
    const totalLinksCount = departmentIds.length + professionalIds.length;

    const handleZeroFees = () => {
        const next: Record<number, string> = { ...feesInputByInstallment };
        for (let i = 1; i <= effectiveMax; i++) {
            next[i] = bpsToPercentInput(0);
        }
        setFeesInputByInstallment(next);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setFormError(null);

        const trimmedName = name.trim();
        if (trimmedName.length < 2) {
            setActiveTab('general');
            setFormError('Informe o nome do meio de pagamento (mínimo 2 caracteres).');
            return;
        }

        if (supportsInstallments && (maxInstallments < 2 || maxInstallments > 24)) {
            setActiveTab('general');
            setFormError('O máximo de parcelas deve ficar entre 2 e 24.');
            return;
        }

        const parsedFees: { installments: number; feeBps: number }[] = [];
        for (let inst = 1; inst <= effectiveMax; inst++) {
            const raw = (feesInputByInstallment[inst] ?? '').trim();
            const bps = raw === '' ? 0 : parseInputToBps(raw);
            if (bps === null) {
                setActiveTab('fees');
                setFormError(`Taxa inválida para ${inst}x (informe entre 0,00% e 100,00%).`);
                return;
            }
            parsedFees.push({ installments: inst, feeBps: bps });
        }

        const payload = {
            name: trimmedName,
            pricingMode,
            supportsInstallments,
            maxInstallments: effectiveMax,
            defaultFeeBps: parsedFees[0]?.feeBps ?? 0,
            isActive,
            fees: parsedFees,
            departmentIds,
            professionalIds,
        };

        try {
            if (editingMethod) {
                await updateMutation.mutateAsync({
                    paymentMethodId: editingMethod.id,
                    payload: {
                        ...payload,
                        expectedUpdatedAt: editingMethod.updatedAt,
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Meio de pagamento atualizado',
                    description: `${trimmedName} foi salvo com sucesso.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Meio de pagamento criado',
                    description: `${trimmedName} foi adicionado às configurações.`,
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
                aria-label="Seções do meio de pagamento"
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
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dados gerais</span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'fees'}
                    onClick={() => setActiveTab('fees')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'fees'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <Percent className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tabela de taxas</span>
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {effectiveMax === 1 ? '1x' : `1x–${effectiveMax}x`}
                    </span>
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
            </nav>

            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'general' && 'hidden')}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                    <Input
                        id="pm-name"
                        label="Nome do meio de pagamento"
                        requiredMark
                        placeholder="Ex.: Pix, Cartão de Crédito"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />

                    <Select
                        id="pm-pricing-mode"
                        label="Tabela de preço aplicada"
                        requiredMark
                        value={pricingMode}
                        onChange={(e) => setPricingMode(e.target.value as FinancialPricingMode)}
                    >
                        {Object.entries(PRICING_MODE_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Permite parcelamento
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Habilita seleção de número de parcelas e tabela de taxa por parcela.
                        </p>
                    </div>
                    <Switch
                        id="pm-supports-installments"
                        checked={supportsInstallments}
                        onChange={(checked) => {
                            setSupportsInstallments(checked);
                            if (checked && maxInstallments < 2) {
                                setMaxInstallments(12);
                            }
                        }}
                        ariaLabel="Permite parcelamento"
                    />
                </div>

                {supportsInstallments && (
                    <div className="max-w-xs">
                        <Input
                            id="pm-max-installments"
                            label="Máximo de parcelas"
                            type="number"
                            min={2}
                            max={24}
                            requiredMark
                            value={String(maxInstallments)}
                            onChange={(e) => {
                                const parsed = Number(e.target.value);
                                if (Number.isFinite(parsed)) {
                                    setMaxInstallments(
                                        Math.max(2, Math.min(24, Math.trunc(parsed))),
                                    );
                                }
                            }}
                        />
                    </div>
                )}

                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Meio de pagamento ativo
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Desative caso não seja mais aceito no caixa da clínica.
                        </p>
                    </div>
                    <Switch
                        id="pm-is-active"
                        checked={isActive}
                        onChange={setIsActive}
                        ariaLabel="Meio de pagamento ativo"
                    />
                </div>
            </div>

            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'fees' && 'hidden')}>
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                Tabela de taxas da operadora (%)
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Informe o desconto da maquininha/adquirente por faixa de
                                parcelamento.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleZeroFees}
                            className="text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 cursor-pointer shrink-0"
                        >
                            Zerar taxas
                        </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pt-1">
                        {Array.from({ length: effectiveMax }, (_, idx) => idx + 1).map((inst) => (
                            <Input
                                key={inst}
                                id={`pm-fee-${inst}`}
                                label={effectiveMax === 1 ? 'Taxa (%)' : `${inst}x (%)`}
                                inputMode="numeric"
                                placeholder="0,00%"
                                value={feesInputByInstallment[inst] ?? ''}
                                onChange={(e) =>
                                    setFeesInputByInstallment((prev) => ({
                                        ...prev,
                                        [inst]: formatPercentageMask(e.target.value, prev[inst]),
                                    }))
                                }
                            />
                        ))}
                    </div>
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
                    entityLabel="meio de pagamento"
                />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
                    Cancelar
                </Button>
                <Button type="submit" variant="primary" loading={isSubmitting}>
                    {editingMethod ? 'Salvar alterações' : 'Cadastrar meio'}
                </Button>
            </div>
        </form>
    );
}

export function PaymentMethodFormModal({
    open,
    onClose,
    editingMethod,
    departments,
    professionals,
}: PaymentMethodFormModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={editingMethod ? 'Editar meio de pagamento' : 'Novo meio de pagamento'}
            description="Defina tabela de preço aplicada, parcelamento, taxas e vínculos."
        >
            <PaymentMethodFormContent
                key={editingMethod ? `${editingMethod.id}:${editingMethod.updatedAt}` : 'new'}
                onClose={onClose}
                editingMethod={editingMethod}
                departments={departments}
                professionals={professionals}
            />
        </Modal>
    );
}
