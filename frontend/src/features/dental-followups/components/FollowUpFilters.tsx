import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { CLINICAL_SERVICE_CATEGORY_LABELS } from '@/features/financial/utils/money';
import type { ClinicalServiceCategory } from '@/features/financial/types';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import type { ApiPatientListItem } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import { Button } from '@/shared/components/ui/Button';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Select } from '@/shared/components/ui/FormFields';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { ClipboardList, Filter, FlaskConical, HeartPulse, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DentalFollowupBoardFilters, DentalFollowupOptions } from '../types';
import { normalizeFollowUpSearchText } from '../utils';

interface FollowUpFiltersProps {
    filters: DentalFollowupBoardFilters;
    options: DentalFollowupOptions | undefined;
    onChange: (filters: DentalFollowupBoardFilters) => void;
    onClear: () => void;
}

export function FollowUpFilters({ filters, options, onChange, onClear }: FollowUpFiltersProps) {
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const canSearchPatients =
        !loadingPermissions &&
        (can(PERMISSIONS.PATIENTS_SHOW) ||
            can(PERMISSIONS.PATIENTS_SHOW_ALL) ||
            can(PERMISSIONS.PATIENTS_CREATE));

    const [patientSearch, setPatientSearch] = useState('');
    const debouncedPatientSearch = useDebounce(patientSearch.trim(), 250);
    const hasMinimumPatientSearch = canSearchPatients && debouncedPatientSearch.length >= 1;
    const { data: patientsData, isFetching: isSearchingPatients } = usePatientsList(
        { page: 1, limit: 8, search: debouncedPatientSearch },
        hasMinimumPatientSearch,
    );

    const patientOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        if (!hasMinimumPatientSearch) return [];
        return (patientsData?.patients ?? []).map((patient: ApiPatientListItem) => ({
            id: patient.id,
            label: getPatientDisplayName(patient),
            sublabel: `${formatCpfDisplay(patient.cpf)} · ${formatPhoneMask(patient.phone)}`,
            badge:
                patient.coverageType === 'convenio'
                    ? patient.insuranceName || 'Convênio'
                    : 'Particular',
        }));
    }, [hasMinimumPatientSearch, patientsData?.patients]);

    const selectedPatientOption: AsyncSearchComboboxOption | null = filters.patient
        ? { id: filters.patient, label: filters.patient, sublabel: 'Paciente selecionado' }
        : null;

    const treatmentOptions = useMemo<AsyncSearchComboboxOption[]>(
        () =>
            (options?.services ?? []).map((service) => ({
                id: service.id,
                label: service.name,
                sublabel:
                    CLINICAL_SERVICE_CATEGORY_LABELS[service.category as ClinicalServiceCategory] ??
                    service.category,
            })),
        [options?.services],
    );

    const [treatmentSearch, setTreatmentSearch] = useState('');
    const normalizedTreatmentSearch = normalizeFollowUpSearchText(treatmentSearch);
    const filteredTreatmentOptions = useMemo(() => {
        if (normalizedTreatmentSearch.length === 0) return [];
        return treatmentOptions.filter((option) => {
            const haystack = normalizeFollowUpSearchText(
                `${option.label} ${option.sublabel ?? ''}`,
            );
            return haystack.includes(normalizedTreatmentSearch);
        });
    }, [normalizedTreatmentSearch, treatmentOptions]);

    const selectedTreatmentOption: AsyncSearchComboboxOption | null = filters.treatment
        ? (treatmentOptions.find(
              (option) =>
                  normalizeFollowUpSearchText(option.label) ===
                  normalizeFollowUpSearchText(filters.treatment ?? ''),
          ) ?? { id: filters.treatment, label: filters.treatment })
        : null;

    const laboratoryOptions = useMemo<AsyncSearchComboboxOption[]>(
        () =>
            (options?.laboratories ?? []).map((laboratory) => ({
                id: laboratory.id,
                label: laboratory.name,
                sublabel: formatPhoneMask(laboratory.whatsappPhone) || undefined,
            })),
        [options?.laboratories],
    );

    const [laboratorySearch, setLaboratorySearch] = useState('');
    const normalizedLaboratorySearch = normalizeFollowUpSearchText(laboratorySearch);
    const filteredLaboratoryOptions = useMemo(() => {
        if (normalizedLaboratorySearch.length === 0) return [];
        return laboratoryOptions.filter((option) => {
            const haystack = normalizeFollowUpSearchText(
                `${option.label} ${option.sublabel ?? ''}`,
            );
            return haystack.includes(normalizedLaboratorySearch);
        });
    }, [laboratoryOptions, normalizedLaboratorySearch]);

    const selectedLaboratoryOption: AsyncSearchComboboxOption | null = filters.laboratory
        ? (laboratoryOptions.find(
              (option) =>
                  normalizeFollowUpSearchText(option.label) ===
                  normalizeFollowUpSearchText(filters.laboratory ?? ''),
          ) ?? { id: filters.laboratory, label: filters.laboratory })
        : null;

    const hasFilters = Boolean(
        filters.patient?.trim() ||
        filters.treatment?.trim() ||
        filters.laboratory?.trim() ||
        filters.overdue,
    );

    const handleClear = () => {
        setPatientSearch('');
        setTreatmentSearch('');
        setLaboratorySearch('');
        onClear();
    };

    return (
        <section
            aria-label="Filtros do FollowUp Odontológico"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    <Filter
                        className="h-4 w-4 text-brand-700 dark:text-brand-300"
                        aria-hidden="true"
                    />
                    <span>Filtros</span>
                </div>
                {hasFilters && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleClear}
                        leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="text-slate-600 dark:text-slate-300"
                    >
                        Limpar filtros
                    </Button>
                )}
            </div>
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AsyncSearchCombobox
                    label="Paciente"
                    disableDropdown={!canSearchPatients}
                    minSearchLength={1}
                    loading={
                        hasMinimumPatientSearch &&
                        (isSearchingPatients ||
                            (patientSearch.trim().length >= 1 &&
                                patientSearch.trim() !== debouncedPatientSearch))
                    }
                    searchValue={patientSearch}
                    onSearchChange={setPatientSearch}
                    selectedOption={selectedPatientOption}
                    onSelect={(option) => onChange({ ...filters, patient: option?.label })}
                    options={patientOptions}
                    placeholder={
                        canSearchPatients
                            ? 'Digite o nome do paciente...'
                            : 'Busca de pacientes sem permissão'
                    }
                    emptyMessage="Nenhum paciente encontrado."
                    icon={<HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />}
                />
                <AsyncSearchCombobox
                    label="Tratamento"
                    minSearchLength={1}
                    searchValue={treatmentSearch}
                    onSearchChange={setTreatmentSearch}
                    selectedOption={selectedTreatmentOption}
                    onSelect={(option) => onChange({ ...filters, treatment: option?.label })}
                    options={filteredTreatmentOptions}
                    placeholder="Digite o nome do serviço..."
                    emptyMessage="Nenhum serviço odontológico encontrado."
                    icon={<ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />}
                />
                <AsyncSearchCombobox
                    label="Laboratório"
                    minSearchLength={1}
                    searchValue={laboratorySearch}
                    onSearchChange={setLaboratorySearch}
                    selectedOption={selectedLaboratoryOption}
                    onSelect={(option) => onChange({ ...filters, laboratory: option?.label })}
                    options={filteredLaboratoryOptions}
                    placeholder="Digite o nome do laboratório..."
                    emptyMessage="Nenhum laboratório encontrado."
                    icon={<FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />}
                />
                <Select
                    id="filter-followup-overdue"
                    label="Prazo"
                    value={filters.overdue ? 'overdue' : 'all'}
                    onChange={(event) =>
                        onChange({
                            ...filters,
                            overdue: event.target.value === 'overdue' ? true : undefined,
                        })
                    }
                >
                    <option value="all">Todos os prazos</option>
                    <option value="overdue">Somente em atraso</option>
                </Select>
            </div>
        </section>
    );
}
