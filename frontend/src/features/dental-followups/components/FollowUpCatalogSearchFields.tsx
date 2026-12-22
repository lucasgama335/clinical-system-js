import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    formatCentsToBRL,
} from '@/features/financial/utils/money';
import type { ClinicalServiceCategory } from '@/features/financial/types';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { ClipboardList, Stethoscope } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { DentalFollowupOptions } from '../types';
import { normalizeFollowUpSearchText } from '../utils';

interface LocalCatalogSearchFieldProps {
    label: string;
    placeholder: string;
    emptyMessage: string;
    icon: ReactNode;
    options: readonly AsyncSearchComboboxOption[];
    value: string;
    selectedFallbackLabel?: string | null;
    disabled?: boolean;
    error?: string;
    onChange: (id: string) => void;
}

function LocalCatalogSearchField({
    label,
    placeholder,
    emptyMessage,
    icon,
    options,
    value,
    selectedFallbackLabel,
    disabled = false,
    error,
    onChange,
}: LocalCatalogSearchFieldProps) {
    const [search, setSearch] = useState('');
    const normalizedSearch = normalizeFollowUpSearchText(search);

    const filteredOptions = useMemo(() => {
        if (normalizedSearch.length === 0) return [];
        return options
            .filter((option) => {
                const haystack = normalizeFollowUpSearchText(
                    `${option.label} ${option.sublabel ?? ''} ${option.badge ?? ''}`,
                );
                return haystack.includes(normalizedSearch);
            })
            .slice(0, 50);
    }, [normalizedSearch, options]);

    const selectedOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!value) return null;
        const matched = options.find((option) => option.id === value);
        if (matched) return matched;
        if (selectedFallbackLabel) {
            return { id: value, label: selectedFallbackLabel };
        }
        return null;
    }, [options, selectedFallbackLabel, value]);

    return (
        <AsyncSearchCombobox
            label={label}
            requiredMark
            disabled={disabled}
            minSearchLength={1}
            searchValue={search}
            onSearchChange={setSearch}
            selectedOption={selectedOption}
            onSelect={(option) => onChange(option?.id ?? '')}
            options={filteredOptions}
            placeholder={placeholder}
            emptyMessage={emptyMessage}
            error={error}
            icon={icon}
        />
    );
}

interface FollowUpProfessionalSearchFieldProps {
    professionals: DentalFollowupOptions['professionals'];
    value: string;
    selectedFallbackLabel?: string | null;
    disabled?: boolean;
    error?: string;
    onChange: (professionalId: string) => void;
}

export function FollowUpProfessionalSearchField({
    professionals,
    value,
    selectedFallbackLabel,
    disabled = false,
    error,
    onChange,
}: FollowUpProfessionalSearchFieldProps) {
    const options = useMemo<AsyncSearchComboboxOption[]>(
        () =>
            professionals.map((professional) => ({
                id: professional.id,
                label: professional.name,
            })),
        [professionals],
    );

    return (
        <LocalCatalogSearchField
            label="Profissional"
            placeholder="Digite o nome do profissional..."
            emptyMessage="Nenhum profissional encontrado."
            icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
            options={options}
            value={value}
            selectedFallbackLabel={selectedFallbackLabel}
            disabled={disabled}
            error={error}
            onChange={onChange}
        />
    );
}

interface FollowUpDentalServiceSearchFieldProps {
    services: DentalFollowupOptions['services'];
    value: string;
    selectedFallbackLabel?: string | null;
    disabled?: boolean;
    error?: string;
    onChange: (serviceId: string) => void;
}

export function FollowUpDentalServiceSearchField({
    services,
    value,
    selectedFallbackLabel,
    disabled = false,
    error,
    onChange,
}: FollowUpDentalServiceSearchFieldProps) {
    const options = useMemo<AsyncSearchComboboxOption[]>(
        () =>
            services.map((service) => ({
                id: service.id,
                label: service.name,
                sublabel:
                    CLINICAL_SERVICE_CATEGORY_LABELS[service.category as ClinicalServiceCategory] ??
                    service.category,
                badge: formatCentsToBRL(service.cashPriceCents),
            })),
        [services],
    );

    return (
        <LocalCatalogSearchField
            label="Serviço odontológico"
            placeholder={
                services.length === 0
                    ? 'Nenhum serviço odontológico ativo disponível'
                    : 'Digite o nome ou categoria do serviço...'
            }
            emptyMessage="Nenhum serviço odontológico encontrado."
            icon={<ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />}
            options={options}
            value={value}
            selectedFallbackLabel={selectedFallbackLabel}
            disabled={disabled}
            error={error}
            onChange={onChange}
        />
    );
}
