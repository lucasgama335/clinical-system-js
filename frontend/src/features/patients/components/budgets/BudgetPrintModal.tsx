import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import {
    DEFAULT_BUDGET_PRINT_OPTIONS,
    printPatientBudget,
    type BudgetPrintOptions,
} from '@/features/patients/utils/printPatientBudget';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { Printer } from 'lucide-react';
import { useState } from 'react';

interface BudgetPrintModalProps {
    open: boolean;
    onClose: () => void;
    patient: ApiPatient;
    budget: ApiPatientBudgetDetail;
}

const PRINT_OPTION_ITEMS: readonly {
    key: keyof BudgetPrintOptions;
    label: string;
    description: string;
}[] = [
    {
        key: 'showDescription',
        label: 'Descrição do orçamento',
        description: 'Inclui a descrição cadastrada para identificar o orçamento.',
    },
    {
        key: 'showItemValues',
        label: 'Valor de cada procedimento',
        description: 'Exibe a coluna com o valor individual de cada serviço.',
    },
    {
        key: 'showTotal',
        label: 'Valor total',
        description: 'Exibe subtotal, desconto e valor total do orçamento.',
    },
];

export function BudgetPrintModal(props: BudgetPrintModalProps) {
    if (!props.open) return null;
    return <BudgetPrintModalContent key={props.budget.id} {...props} />;
}

function BudgetPrintModalContent({ open, onClose, patient, budget }: BudgetPrintModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [options, setOptions] = useState<BudgetPrintOptions>(DEFAULT_BUDGET_PRINT_OPTIONS);
    const [printing, setPrinting] = useState(false);

    const handlePrint = async () => {
        if (printing) return;
        setPrinting(true);
        try {
            await printPatientBudget(patient, budget, options);
            onClose();
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setPrinting(false);
        }
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={`Imprimir orçamento nº ${budget.number}`}
            description="Escolha o que deve aparecer na impressão antes de abrir o diálogo do navegador."
            size="md"
            dismissible={!printing}
        >
            <div className="space-y-4">
                <div className="space-y-2.5">
                    {PRINT_OPTION_ITEMS.map((item) => (
                        <div
                            key={item.key}
                            className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {item.label}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    {item.description}
                                </p>
                            </div>
                            <Switch
                                checked={options[item.key]}
                                onChange={(checked) =>
                                    setOptions((current) => ({
                                        ...current,
                                        [item.key]: checked,
                                    }))
                                }
                                ariaLabel={`Exibir ${item.label.toLowerCase()} na impressão`}
                                disabled={printing}
                            />
                        </div>
                    ))}
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={printing}
                        onClick={onClose}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        loading={printing}
                        leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => void handlePrint()}
                    >
                        Imprimir
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
