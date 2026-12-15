import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { ActiveStatusText } from '@/shared/components/ui/StatusIndicator';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfMask } from '@/shared/utils/masks';
import { ClipboardList, HeartPulse, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Patient, PatientStatus } from '../types';
import { calculateAge, filterPatients, getPatientDisplayName } from '../utils/clinical';

const PAGE_LIMIT = 20;

const STATUS_TABS: readonly { id: PatientStatus | 'all'; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'active', label: 'Ativos' },
    { id: 'inactive', label: 'Inativos' },
];

export function PatientsPage() {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);

    // Estado vazio provisório — será substituído pelo hook TanStack Query quando a API de pacientes existir
    const [patients] = useState<Patient[]>([]);

    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<PatientStatus | 'all'>('all');
    const [deletingPatient, setDeletingPatient] = useState<Patient | null>(null);

    const filteredData = useMemo(
        () =>
            filterPatients(patients, {
                search,
                status: statusFilter,
            }),
        [patients, search, statusFilter],
    );

    const totalPages = Math.max(1, Math.ceil(filteredData.length / PAGE_LIMIT));
    const currentPage = Math.min(page, totalPages);
    const paginatedData = useMemo(() => {
        const start = (currentPage - 1) * PAGE_LIMIT;
        return filteredData.slice(start, start + PAGE_LIMIT);
    }, [filteredData, currentPage]);

    const hasActiveFilters = search.trim().length > 0 || statusFilter !== 'all';

    const handleConfirmDelete = () => {
        if (!deletingPatient) return;
        addToast({
            variant: 'info',
            title: 'Integração pendente',
            description: `A exclusão de ${getPatientDisplayName(deletingPatient)} será ativada após a integração com a API.`,
        });
        setDeletingPatient(null);
    };

    return (
        <div className="space-y-6">
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Pacientes
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Busque cadastros, registre novos pacientes e acesse o prontuário clínico
                        completo.
                    </p>
                </div>

                <Button
                    onClick={() => navigate('/app/patients/novo')}
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    className="self-start sm:self-auto"
                >
                    Novo paciente
                </Button>
            </section>

            <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={search}
                    onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar por nome, CPF, telefone ou convênio..."
                    aria-label="Buscar pacientes"
                    containerClassName="flex-1 sm:max-w-md"
                />

                <div
                    role="group"
                    aria-label="Filtrar pacientes por situação"
                    className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 self-start sm:self-auto"
                >
                    {STATUS_TABS.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            aria-pressed={statusFilter === tab.id}
                            onClick={() => {
                                setStatusFilter(tab.id);
                                setPage(1);
                            }}
                            className={cn(
                                'min-h-9.5 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                statusFilter === tab.id
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </section>

            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Exibindo {filteredData.length} de {patients.length} paciente
                {patients.length === 1 ? '' : 's'}
            </p>

            {filteredData.length === 0 ? (
                <EmptyState
                    icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasActiveFilters
                            ? 'Nenhum paciente encontrado'
                            : 'Nenhum paciente cadastrado'
                    }
                    description={
                        hasActiveFilters
                            ? 'Não encontramos registros para a busca informada. Tente limpar os filtros.'
                            : 'Cadastre seu primeiro paciente ou conecte a API para carregar os registros clínicos.'
                    }
                    action={
                        hasActiveFilters ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearch('');
                                    setStatusFilter('all');
                                    setPage(1);
                                }}
                            >
                                Limpar filtros
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate('/app/patients/novo')}
                            >
                                Novo paciente
                            </Button>
                        )
                    }
                />
            ) : (
                <>
                    {/* Tabela Desktop */}
                    <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Paciente
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Contato
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Convênio
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Situação
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Ações
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {paginatedData.map((patient) => {
                                    const displayName = getPatientDisplayName(patient);
                                    const age = calculateAge(patient.birthDate);
                                    const isConvenio = patient.coverageType === 'convenio';

                                    return (
                                        <tr
                                            key={patient.id}
                                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                        >
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Avatar name={displayName} size="sm" />
                                                    <div className="min-w-0">
                                                        <Link
                                                            to={`/app/patients/${patient.id}/prontuario`}
                                                            className="font-medium text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-400 truncate block transition-colors"
                                                        >
                                                            {displayName}
                                                        </Link>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                                            {formatCpfMask(patient.cpf)}
                                                            {age !== null ? ` · ${age} anos` : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="min-w-0">
                                                    <p className="text-sm text-slate-800 dark:text-slate-200 font-mono tabular-nums whitespace-nowrap">
                                                        {patient.phone}
                                                    </p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-50">
                                                        {patient.email || 'Sem e-mail'}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div>
                                                    <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                                        {isConvenio
                                                            ? patient.insuranceName || 'Convênio'
                                                            : 'Particular'}
                                                    </p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                                        {isConvenio
                                                            ? patient.insuranceCardNumber ||
                                                              formatDateBr(patient.birthDate)
                                                            : formatDateBr(patient.birthDate)}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                                <ActiveStatusText active={patient.isActive} />
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Link
                                                        to={`/app/patients/${patient.id}/prontuario`}
                                                        className="inline-flex min-h-9.5 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/15 whitespace-nowrap transition-colors"
                                                    >
                                                        <ClipboardList
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Prontuário</span>
                                                    </Link>
                                                    <Link
                                                        to={`/app/patients/${patient.id}/editar`}
                                                        aria-label={`Editar paciente ${displayName}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingPatient(patient)}
                                                        aria-label={`Excluir paciente ${displayName}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                                    >
                                                        <Trash2
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Cards Mobile */}
                    <div className="space-y-3 md:hidden">
                        {paginatedData.map((patient) => {
                            const displayName = getPatientDisplayName(patient);
                            const age = calculateAge(patient.birthDate);
                            const coverageLabel =
                                patient.coverageType === 'convenio'
                                    ? patient.insuranceName || 'Convênio'
                                    : 'Particular';

                            return (
                                <article
                                    key={patient.id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar name={displayName} size="md" />
                                            <div className="min-w-0">
                                                <Link
                                                    to={`/app/patients/${patient.id}/prontuario`}
                                                    className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate block"
                                                >
                                                    {displayName}
                                                </Link>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                                    {formatCpfMask(patient.cpf)}
                                                    {age !== null ? ` · ${age} anos` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <ActiveStatusText active={patient.isActive} />
                                    </div>

                                    <div className="mt-3 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                                        <p className="font-mono tabular-nums">{patient.phone}</p>
                                        <p>
                                            {coverageLabel}
                                            {patient.email ? ` · ${patient.email}` : ''}
                                        </p>
                                    </div>

                                    <div className="mt-3.5 flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <Link
                                            to={`/app/patients/${patient.id}/prontuario`}
                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/15"
                                        >
                                            <ClipboardList
                                                className="h-4 w-4 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>Abrir prontuário</span>
                                        </Link>

                                        <div className="flex items-center gap-1">
                                            <Link
                                                to={`/app/patients/${patient.id}/editar`}
                                                aria-label={`Editar paciente ${displayName}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                            >
                                                <Pencil className="h-4 w-4" aria-hidden="true" />
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => setDeletingPatient(patient)}
                                                aria-label={`Excluir paciente ${displayName}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    <Pagination
                        page={currentPage}
                        totalPages={totalPages}
                        onPageChange={setPage}
                        ariaLabel="Paginação de pacientes"
                    />
                </>
            )}

            <ConfirmDialog
                open={Boolean(deletingPatient)}
                onClose={() => setDeletingPatient(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir paciente"
                description="Esta ação remove o cadastro do paciente da base de dados."
                confirmLabel="Confirmar exclusão"
                variant="danger"
            >
                <p>
                    Deseja remover{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingPatient ? getPatientDisplayName(deletingPatient) : ''}
                    </strong>{' '}
                    (CPF{' '}
                    <span className="font-mono tabular-nums">
                        {deletingPatient ? formatCpfMask(deletingPatient.cpf) : ''}
                    </span>
                    )?
                </p>
            </ConfirmDialog>
        </div>
    );
}
