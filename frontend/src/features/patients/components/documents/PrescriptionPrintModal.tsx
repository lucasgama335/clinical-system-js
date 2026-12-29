import type { PatientDocumentPrintFormat } from '@/features/patients/utils/printPatientDocument';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { cn } from '@/shared/utils/cn';
import { FileText, Loader2, ReceiptText } from 'lucide-react';

interface PrescriptionPrintModalProps {
    open: boolean;
    documentTitle: string;
    printingFormat: PatientDocumentPrintFormat | null;
    onClose: () => void;
    onSelect: (format: PatientDocumentPrintFormat) => void;
}

const PRINT_FORMAT_OPTIONS: readonly {
    value: PatientDocumentPrintFormat;
    label: string;
    description: string;
    icon: typeof FileText;
}[] = [
    {
        value: 'a4',
        label: 'A4 — Folha comum',
        description: 'Tamanho padrão A4 (210 × 297 mm) para impressão em folha comum.',
        icon: FileText,
    },
    {
        value: 'a5',
        label: 'A5 — Folha de receituário',
        description: 'Formato A5 (148 × 210 mm), ideal para talão ou folha de receituário.',
        icon: ReceiptText,
    },
];

export function PrescriptionPrintModal({
    open,
    documentTitle,
    printingFormat,
    onClose,
    onSelect,
}: PrescriptionPrintModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Imprimir receituário"
            description={documentTitle}
            size="md"
            dismissible={printingFormat === null}
        >
            <div className="space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Escolha o tamanho do papel para imprimir esta receita.
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {PRINT_FORMAT_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const selected = printingFormat === option.value;
                        const disabled = printingFormat !== null;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                disabled={disabled}
                                aria-busy={selected || undefined}
                                onClick={() => onSelect(option.value)}
                                className={cn(
                                    'flex cursor-pointer flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-70',
                                    selected
                                        ? 'border-brand-500 bg-brand-50/70 dark:border-brand-500 dark:bg-brand-500/10'
                                        : 'border-slate-200 bg-slate-50/70 hover:border-brand-300 hover:bg-brand-50/50 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-brand-600 dark:hover:bg-brand-500/10',
                                )}
                            >
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
                                    {selected ? (
                                        <Loader2
                                            className="h-4 w-4 animate-spin"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Icon className="h-4 w-4" aria-hidden="true" />
                                    )}
                                </span>
                                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {option.label}
                                </span>
                                <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                    {option.description}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={printingFormat !== null}
                        onClick={onClose}
                    >
                        Cancelar
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
