import { cn } from '@/shared/utils/cn';
import type { WhatsappFilterOption } from '../schemas/whatsappResponseSchemas';

interface SelectionListProps {
    legend: string;
    helperText: string;
    options: readonly WhatsappFilterOption[];
    selectedIds: readonly string[];
    onChange: (ids: string[]) => void;
    isLoading: boolean;
    isError: boolean;
    emptyLabel: string;
}

function SelectionList({
    legend,
    helperText,
    options,
    selectedIds,
    onChange,
    isLoading,
    isError,
    emptyLabel,
}: SelectionListProps) {
    const toggle = (id: string) => {
        onChange(
            selectedIds.includes(id)
                ? selectedIds.filter((item) => item !== id)
                : [...selectedIds, id],
        );
    };

    return (
        <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {legend}
            </legend>
            <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
            {isLoading ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Carregando opções...
                </p>
            ) : isError ? (
                <p className="rounded-lg border border-dashed border-red-200 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:text-red-300">
                    Não foi possível carregar as opções. A regra vale para todos.
                </p>
            ) : options.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {emptyLabel}
                </p>
            ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                    {options.map((option) => {
                        const checked = selectedIds.includes(option.id);
                        return (
                            <label
                                key={option.id}
                                className={cn(
                                    'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
                                    checked
                                        ? 'bg-brand-50 text-brand-900 dark:bg-brand-500/15 dark:text-brand-100'
                                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60',
                                )}
                            >
                                <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggle(option.id)}
                                    className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600 dark:border-slate-600"
                                />
                                <span>{option.name}</span>
                            </label>
                        );
                    })}
                </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedIds.length === 0
                    ? 'Nenhum selecionado: vale para todos.'
                    : `${selectedIds.length} selecionado(s).`}
            </p>
        </fieldset>
    );
}

interface WhatsAppFilterSelectorProps {
    departments: readonly WhatsappFilterOption[];
    professionals: readonly WhatsappFilterOption[];
    selectedDepartmentIds: readonly string[];
    selectedProfessionalIds: readonly string[];
    onChangeDepartments: (ids: string[]) => void;
    onChangeProfessionals: (ids: string[]) => void;
    isLoading?: boolean;
    isError?: boolean;
}

export function WhatsAppFilterSelector({
    departments,
    professionals,
    selectedDepartmentIds,
    selectedProfessionalIds,
    onChangeDepartments,
    onChangeProfessionals,
    isLoading = false,
    isError = false,
}: WhatsAppFilterSelectorProps) {
    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectionList
                legend="Departamentos"
                helperText="Marque um ou mais departamentos para filtrar. Sem seleção, vale para todos."
                options={departments}
                selectedIds={selectedDepartmentIds}
                onChange={onChangeDepartments}
                isLoading={isLoading}
                isError={isError}
                emptyLabel="Nenhum departamento cadastrado."
            />
            <SelectionList
                legend="Profissionais"
                helperText="Marque um ou mais profissionais para filtrar. Sem seleção, vale para todos."
                options={professionals}
                selectedIds={selectedProfessionalIds}
                onChange={onChangeProfessionals}
                isLoading={isLoading}
                isError={isError}
                emptyLabel="Nenhum profissional ativo encontrado."
            />
        </div>
    );
}
