import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { normalizeTextForSearch } from '@/shared/utils/normalizeTextForSearch';
import { Stethoscope } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ApiCheckoutProfessionalOption } from '../../types';

interface ItemProfessionalComboboxProps {
    professionals: readonly ApiCheckoutProfessionalOption[];
    selectedId: string;
    fallbackName: string;
    disabled: boolean;
    onSelect: (professionalId: string) => void;
}

export function ItemProfessionalCombobox({
    professionals,
    selectedId,
    fallbackName,
    disabled,
    onSelect,
}: ItemProfessionalComboboxProps) {
    const [search, setSearch] = useState('');

    const selectedOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!selectedId) return null;
        const matched = professionals.find((prof) => prof.id === selectedId);
        if (matched) {
            return {
                id: matched.id,
                label: matched.name,
                sublabel: matched.subtitle ?? undefined,
            };
        }
        return {
            id: selectedId,
            label: fallbackName,
        };
    }, [fallbackName, professionals, selectedId]);

    const filteredOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(search);
        if (!needle) return [];
        return professionals
            .filter((prof) =>
                normalizeTextForSearch(`${prof.name} ${prof.subtitle ?? ''}`).includes(needle),
            )
            .map((prof) => ({
                id: prof.id,
                label: prof.name,
                sublabel: prof.subtitle ?? undefined,
            }));
    }, [professionals, search]);

    return (
        <AsyncSearchCombobox
            label="Profissional"
            disabled={disabled}
            minSearchLength={1}
            searchValue={search}
            onSearchChange={setSearch}
            selectedOption={selectedOption}
            onSelect={(option) => onSelect(option?.id ?? '')}
            options={filteredOptions}
            placeholder="Digite o nome do profissional..."
            emptyMessage="Nenhum profissional encontrado."
            icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
        />
    );
}
