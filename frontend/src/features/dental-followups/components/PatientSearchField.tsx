import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import type { ApiPatientListItem } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { AsyncSearchCombobox } from '@/shared/components/ui/AsyncSearchCombobox';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { HeartPulse } from 'lucide-react';
import { useState } from 'react';

export interface PatientSelection {
    id: string;
    name: string;
}

interface PatientSearchFieldProps {
    value: PatientSelection | null;
    onChange: (value: PatientSelection | null) => void;
    error?: string;
    disabled?: boolean;
}

export function PatientSearchField({
    value,
    onChange,
    error,
    disabled = false,
}: PatientSearchFieldProps) {
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const canSearchPatients =
        !loadingPermissions &&
        (can(PERMISSIONS.PATIENTS_SHOW) ||
            can(PERMISSIONS.PATIENTS_SHOW_ALL) ||
            can(PERMISSIONS.PATIENTS_CREATE));
    const [query, setQuery] = useState('');
    const debouncedQuery = useDebounce(query.trim(), 250);
    const hasMinimumSearch = canSearchPatients && debouncedQuery.length >= 1;
    const {
        data: patientsData,
        isFetching: isSearchingPatients,
        isError: isPatientsError,
        error: patientsError,
    } = usePatientsList(
        { page: 1, limit: 6, search: debouncedQuery },
        !disabled && hasMinimumSearch,
    );
    const matchingPatients = hasMinimumSearch ? (patientsData?.patients ?? []) : [];

    const selectedOption = value
        ? {
              id: value.id,
              label: value.name,
              sublabel: 'Paciente cadastrado',
          }
        : null;

    const handleSearchChange = (rawValue: string) => {
        setQuery(rawValue);
        if (value) {
            onChange(null);
        }
    };

    const handleSelect = (option: { id: string } | null) => {
        if (!option) {
            onChange(null);
            setQuery('');
            return;
        }
        const found = matchingPatients.find((patient) => patient.id === option.id);
        if (found) {
            onChange({ id: found.id, name: getPatientDisplayName(found) });
            setQuery('');
        }
    };

    const options = matchingPatients.map((patient: ApiPatientListItem) => ({
        id: patient.id,
        label: getPatientDisplayName(patient),
        sublabel: `${formatCpfDisplay(patient.cpf)} · ${formatPhoneMask(patient.phone)}`,
        badge:
            patient.coverageType === 'convenio'
                ? patient.insuranceName || 'Convênio'
                : 'Particular',
    }));

    return (
        <div className="space-y-1.5">
            <AsyncSearchCombobox
                label="Paciente"
                requiredMark
                disabled={disabled}
                disableDropdown={!canSearchPatients}
                minSearchLength={1}
                loading={
                    !disabled &&
                    canSearchPatients &&
                    (isSearchingPatients ||
                        (query.trim().length >= 1 && query.trim() !== debouncedQuery))
                }
                searchValue={query}
                onSearchChange={handleSearchChange}
                selectedOption={selectedOption}
                onSelect={handleSelect}
                options={options}
                placeholder={
                    canSearchPatients
                        ? 'Buscar paciente por nome, CPF ou telefone...'
                        : 'Busca de pacientes sem permissão'
                }
                emptyMessage="Nenhum paciente encontrado."
                error={error}
                icon={<HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />}
            />
            {!disabled && hasMinimumSearch && isPatientsError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {getApiErrorMessage(patientsError)}
                </p>
            )}
        </div>
    );
}
