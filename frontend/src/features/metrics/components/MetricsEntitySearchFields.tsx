import type { AppointmentProfessionalOption } from '@/features/appointments/types';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Building2, Stethoscope } from 'lucide-react';
import { useMemo, useState } from 'react';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

interface MetricsDepartmentSearchFieldProps {
    label?: string;
    departments: readonly { id: string; name: string }[];
    value: string;
    loading?: boolean;
    onChange: (departmentId: string) => void;
}

export function MetricsDepartmentSearchField({
    label = 'Departamento',
    departments,
    value,
    loading = false,
    onChange,
}: MetricsDepartmentSearchFieldProps) {
    const [search, setSearch] = useState('');
    const options = useMemo<AsyncSearchComboboxOption[]>(
        () => departments.map((department) => ({ id: department.id, label: department.name })),
        [departments],
    );
    const normalizedSearch = normalizeTextForSearch(search);
    const filteredOptions = useMemo(() => {
        if (normalizedSearch.length === 0) return [];
        return options.filter((option) =>
            normalizeTextForSearch(option.label).includes(normalizedSearch),
        );
    }, [normalizedSearch, options]);
    const selectedOption = value
        ? (options.find((option) => option.id === value) ?? {
              id: value,
              label: 'Departamento selecionado',
          })
        : null;

    return (
        <AsyncSearchCombobox
            label={label}
            loading={loading}
            minSearchLength={1}
            searchValue={search}
            onSearchChange={setSearch}
            selectedOption={selectedOption}
            onSelect={(option) => onChange(option?.id ?? '')}
            options={filteredOptions}
            placeholder="Digite o nome do departamento..."
            emptyMessage="Nenhum departamento encontrado."
            icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
        />
    );
}

interface MetricsProfessionalSearchFieldProps {
    label?: string;
    professionals: readonly AppointmentProfessionalOption[];
    value: string;
    loading?: boolean;
    onChange: (professionalId: string) => void;
}

export function MetricsProfessionalSearchField({
    label = 'Profissional',
    professionals,
    value,
    loading = false,
    onChange,
}: MetricsProfessionalSearchFieldProps) {
    const [search, setSearch] = useState('');
    const options = useMemo<AsyncSearchComboboxOption[]>(
        () =>
            professionals.map((professional) => ({
                id: professional.id,
                label: professional.name,
                sublabel: professional.subtitle ?? undefined,
            })),
        [professionals],
    );
    const normalizedSearch = normalizeTextForSearch(search);
    const filteredOptions = useMemo(() => {
        if (normalizedSearch.length === 0) return [];
        return options.filter((option) =>
            normalizeTextForSearch(`${option.label} ${option.sublabel ?? ''}`).includes(
                normalizedSearch,
            ),
        );
    }, [normalizedSearch, options]);
    const selectedOption = value
        ? (options.find((option) => option.id === value) ?? {
              id: value,
              label: 'Profissional selecionado',
          })
        : null;

    return (
        <AsyncSearchCombobox
            label={label}
            loading={loading}
            minSearchLength={1}
            searchValue={search}
            onSearchChange={setSearch}
            selectedOption={selectedOption}
            onSelect={(option) => onChange(option?.id ?? '')}
            options={filteredOptions}
            placeholder="Digite o nome do profissional..."
            emptyMessage="Nenhum profissional encontrado."
            icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
        />
    );
}
