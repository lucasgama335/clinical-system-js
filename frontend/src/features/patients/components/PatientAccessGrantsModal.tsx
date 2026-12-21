import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useUsersList } from '@/features/users/api/usersQueries';
import { getApiErrorMessage, getApiValidationErrors } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    ArrowRight,
    CalendarClock,
    Clock,
    HeartPulse,
    Loader2,
    Plus,
    ShieldCheck,
    Trash2,
    User,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    useCreatePatientAccessGrant,
    usePatientAccessGrants,
    useRevokePatientAccessGrant,
} from '../api/patientAccessGrantsApi';
import { usePatientsList } from '../api/patientsApi';
import type { ApiPatientAccessGrant } from '../types';
import { getPatientDisplayName } from '../utils/clinical';

function toIsoFromDateTimeLocal(localValue: string): string | undefined {
    const trimmed = localValue.trim();
    if (!trimmed) return undefined;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function toDateTimeLocalAfterHours(hours: number): string {
    const dt = new Date(Date.now() + hours * 3_600_000);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const hh = String(dt.getHours()).padStart(2, '0');
    const min = String(dt.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

type ModalTab = 'list' | 'create';
type ExpirationPreset = 'never' | '24h' | '7d' | '30d' | 'custom';

const EXPIRATION_PRESET_OPTIONS: ReadonlyArray<{
    id: ExpirationPreset;
    label: string;
    hours?: number;
}> = [
    { id: 'never', label: 'Sem expiração' },
    { id: '24h', label: '24 horas', hours: 24 },
    { id: '7d', label: '7 dias', hours: 24 * 7 },
    { id: '30d', label: '30 dias', hours: 24 * 30 },
    { id: 'custom', label: 'Personalizado' },
];

const grantFormSchema = z
    .object({
        granteeUserId: z.string().trim().min(1, 'Selecione o usuário beneficiário.'),
        patientId: z.string().trim().min(1, 'Selecione o paciente.'),
        hasExpiration: z.boolean(),
        expiresAt: z.string().trim(),
        reason: z
            .string()
            .trim()
            .max(300, 'Máximo de 300 caracteres.')
            .refine(
                (val) => val === '' || val.length >= 3,
                'Se informado, o motivo deve ter pelo menos 3 caracteres.',
            ),
    })
    .superRefine((data, ctx) => {
        if (data.hasExpiration) {
            if (!data.expiresAt) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['expiresAt'],
                    message: 'Informe a data e hora de expiração.',
                });
                return;
            }
            const parsed = new Date(data.expiresAt);
            if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now() + 30_000) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['expiresAt'],
                    message: 'A data de expiração deve estar no futuro (mínimo de 30 segundos).',
                });
            }
        }
    });

type GrantFormValues = z.infer<typeof grantFormSchema>;

const GRANT_FORM_FIELDS = new Set<keyof GrantFormValues>([
    'granteeUserId',
    'patientId',
    'expiresAt',
    'reason',
]);

interface PatientAccessGrantsModalProps {
    open: boolean;
    onClose: () => void;
    fixedPatient?: { id: string; name: string };
}

function PatientAccessGrantsModalContent({
    onClose,
    fixedPatient,
}: Omit<PatientAccessGrantsModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const { can, canAny } = useMyPermissions();
    const canReadUsers = can(PERMISSIONS.USERS_SHOW);
    const canReadPatients =
        Boolean(fixedPatient) || canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);

    const [activeTab, setActiveTab] = useState<ModalTab>('list');
    const [listSearch, setListSearch] = useState('');
    const [includeExpired, setIncludeExpired] = useState(false);
    const [expirationPreset, setExpirationPreset] = useState<ExpirationPreset>('never');
    const [userSearch, setUserSearch] = useState('');
    const [patientSearch, setPatientSearch] = useState('');
    const [selectedGrantee, setSelectedGrantee] = useState<AsyncSearchComboboxOption | null>(null);
    const [selectedPatient, setSelectedPatient] = useState<AsyncSearchComboboxOption | null>(null);
    const debouncedUserSearch = useDebounce(userSearch.trim(), 300);
    const debouncedPatientSearch = useDebounce(patientSearch.trim(), 300);
    const [nowMs] = useState(() => Date.now());
    const [grantToRevoke, setGrantToRevoke] = useState<ApiPatientAccessGrant | null>(null);

    const {
        data: usersData,
        isLoading: loadingUsers,
        isFetching: isFetchingUsers,
        isError: usersError,
        error: usersErrorObj,
        refetch: refetchUsers,
    } = useUsersList(
        {
            page: 1,
            limit: 100,
            ...(debouncedUserSearch ? { search: debouncedUserSearch } : {}),
            isActive: true,
        },
        canReadUsers && debouncedUserSearch.length > 0,
    );
    const usersList = debouncedUserSearch.length > 0 ? (usersData?.users ?? []) : [];

    const {
        data: patientsData,
        isLoading: loadingPatients,
        isFetching: isFetchingPatients,
        isError: patientsError,
        error: patientsErrorObj,
        refetch: refetchPatients,
    } = usePatientsList(
        {
            page: 1,
            limit: 50,
            ...(debouncedPatientSearch ? { search: debouncedPatientSearch } : {}),
        },
        !fixedPatient && canReadPatients && debouncedPatientSearch.length > 0,
    );
    const patientsList = debouncedPatientSearch.length > 0 ? (patientsData?.patients ?? []) : [];

    const {
        data: grants = [],
        dataUpdatedAt: grantsUpdatedAt,
        isLoading: loadingGrants,
        isError: grantsError,
        error: grantsErrorObj,
        refetch: refetchGrants,
    } = usePatientAccessGrants(
        {
            ...(fixedPatient ? { patientId: fixedPatient.id } : {}),
            includeExpired,
        },
        true,
    );

    const createGrantMutation = useCreatePatientAccessGrant();
    const revokeGrantMutation = useRevokePatientAccessGrant();

    const isBusy = createGrantMutation.isPending || revokeGrantMutation.isPending;
    const referenceNowMs = grantsUpdatedAt > 0 ? grantsUpdatedAt : nowMs;

    const normalizedSearch = listSearch.trim().toLowerCase();
    const filteredGrants = normalizedSearch
        ? grants.filter(
              (g) =>
                  g.grantee.name.toLowerCase().includes(normalizedSearch) ||
                  g.patient.name.toLowerCase().includes(normalizedSearch) ||
                  (g.reason ?? '').toLowerCase().includes(normalizedSearch),
          )
        : grants;

    const form = useForm<GrantFormValues>({
        resolver: zodResolver(grantFormSchema),
        defaultValues: {
            granteeUserId: '',
            patientId: fixedPatient?.id ?? '',
            hasExpiration: false,
            expiresAt: '',
            reason: '',
        },
    });

    const hasExpiration = useWatch({ control: form.control, name: 'hasExpiration' });

    const handleSelectExpirationPreset = (preset: ExpirationPreset, hours?: number) => {
        setExpirationPreset(preset);
        form.clearErrors('expiresAt');
        if (preset === 'never') {
            form.setValue('hasExpiration', false, { shouldDirty: true });
            form.setValue('expiresAt', '');
            return;
        }
        form.setValue('hasExpiration', true, { shouldDirty: true });
        if (hours) {
            form.setValue('expiresAt', toDateTimeLocalAfterHours(hours), { shouldDirty: true });
        }
    };

    const onSubmit = async (values: GrantFormValues) => {
        try {
            await createGrantMutation.mutateAsync({
                granteeUserId: values.granteeUserId,
                patientId: values.patientId,
                expiresAt:
                    values.hasExpiration && values.expiresAt
                        ? (toIsoFromDateTimeLocal(values.expiresAt) ?? null)
                        : null,
                reason: values.reason ? values.reason : null,
            });
            form.reset({
                granteeUserId: '',
                patientId: fixedPatient?.id ?? '',
                hasExpiration: false,
                expiresAt: '',
                reason: '',
            });
            setSelectedGrantee(null);
            setSelectedPatient(null);
            setUserSearch('');
            setPatientSearch('');
            setExpirationPreset('never');
            setActiveTab('list');
            addToast({
                variant: 'success',
                title: 'Autorização de prontuário concedida',
                description: 'O acesso ao prontuário do paciente foi registrado na auditoria.',
            });
        } catch (err) {
            const fieldErrors = getApiValidationErrors(err);
            for (const item of fieldErrors) {
                if (!item.field || !item.message) continue;
                const fieldName = item.field as keyof GrantFormValues;
                if (GRANT_FORM_FIELDS.has(fieldName)) {
                    form.setError(fieldName, { type: 'server', message: item.message });
                }
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível conceder a autorização',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmRevoke = async () => {
        if (!grantToRevoke) return;
        try {
            await revokeGrantMutation.mutateAsync({
                grantId: grantToRevoke.id,
                patientId: grantToRevoke.patient.id,
            });
            addToast({
                variant: 'info',
                title: 'Autorização revogada',
                description: 'O acesso ao prontuário deste paciente foi removido imediatamente.',
            });
            setGrantToRevoke(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível revogar a autorização',
                description: getApiErrorMessage(err),
            });
        }
    };

    const expiresAtRegister = form.register('expiresAt');

    return (
        <>
            <Modal
                open
                onClose={() => {
                    if (!isBusy) onClose();
                }}
                dismissible={!isBusy}
                title={
                    fixedPatient
                        ? `Autorizações de acesso — ${fixedPatient.name}`
                        : 'Autorizações de acesso ao prontuário'
                }
                description="Conceda ou revogue acesso pontual ao prontuário de um paciente específico para usuários sem vínculo direto."
                size="xl"
            >
                <div className="space-y-5">
                    {/* Segmented Navigation Tabs */}
                    <div
                        role="tablist"
                        aria-label="Seções de autorizações de prontuário"
                        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'list'}
                            onClick={() => setActiveTab('list')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer',
                                activeTab === 'list'
                                    ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                            )}
                        >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Autorizações</span>
                            <span
                                className={cn(
                                    'inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-[10px] font-bold',
                                    activeTab === 'list'
                                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                )}
                            >
                                {grants.length}
                            </span>
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'create'}
                            onClick={() => setActiveTab('create')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer',
                                activeTab === 'create'
                                    ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                            )}
                        >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Nova autorização</span>
                        </button>
                    </div>

                    {activeTab === 'list' ? (
                        <div className="space-y-4">
                            {/* Compact Toolbar */}
                            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                                <SearchInput
                                    surface="subtle"
                                    containerClassName="flex-1 min-w-[200px]"
                                    className="min-h-10"
                                    value={listSearch}
                                    onChange={(e) => setListSearch(e.target.value)}
                                    placeholder="Filtrar autorizações por usuário, paciente ou motivo..."
                                    aria-label="Filtrar lista de autorizações"
                                />

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        aria-pressed={includeExpired}
                                        onClick={() => setIncludeExpired((prev) => !prev)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                                            includeExpired
                                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Exibir expiradas</span>
                                    </button>

                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        leftIcon={
                                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={() => setActiveTab('create')}
                                    >
                                        Nova autorização
                                    </Button>
                                </div>
                            </div>

                            {loadingGrants ? (
                                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-10 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    <span>Carregando autorizações...</span>
                                </div>
                            ) : grantsError ? (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200 space-y-2"
                                >
                                    <p>{getApiErrorMessage(grantsErrorObj)}</p>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void refetchGrants()}
                                    >
                                        Tentar novamente
                                    </Button>
                                </div>
                            ) : grants.length === 0 ? (
                                <EmptyState
                                    icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
                                    title="Nenhuma autorização registrada"
                                    description="Conceda acesso pontual ao prontuário para usuários que precisam visualizar este histórico."
                                    action={
                                        <Button
                                            type="button"
                                            variant="primary"
                                            size="sm"
                                            leftIcon={
                                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                            }
                                            onClick={() => setActiveTab('create')}
                                        >
                                            Conceder primeira autorização
                                        </Button>
                                    }
                                />
                            ) : filteredGrants.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center space-y-2 dark:border-slate-800">
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Nenhuma autorização corresponde ao filtro informado.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setListSearch('')}
                                    >
                                        Limpar filtro
                                    </Button>
                                </div>
                            ) : (
                                <ul className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-0.5">
                                    {filteredGrants.map((grant) => {
                                        const isExpired = Boolean(
                                            grant.expiresAt &&
                                            new Date(grant.expiresAt).getTime() <= referenceNowMs,
                                        );
                                        return (
                                            <li
                                                key={grant.id}
                                                className={cn(
                                                    'flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors',
                                                    isExpired
                                                        ? 'border-red-200/70 bg-red-50/30 dark:border-red-900/50 dark:bg-red-950/10'
                                                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70',
                                                )}
                                            >
                                                <div className="flex items-start gap-3 min-w-0">
                                                    <div
                                                        className={cn(
                                                            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                                                            isExpired
                                                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                                                        )}
                                                    >
                                                        {isExpired ? (
                                                            <Clock
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        ) : (
                                                            <ShieldCheck
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                    </div>

                                                    <div className="space-y-1.5 min-w-0">
                                                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                                            <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                                                                <User
                                                                    className="h-3.5 w-3.5 text-slate-400 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>{grant.grantee.name}</span>
                                                            </span>

                                                            <ArrowRight
                                                                className="h-3.5 w-3.5 text-slate-400 shrink-0"
                                                                aria-hidden="true"
                                                            />

                                                            <span className="inline-flex items-center gap-1 rounded-md border border-brand-200/80 bg-brand-50 px-2 py-0.5 font-medium text-brand-800 dark:border-brand-800/60 dark:bg-brand-950/50 dark:text-brand-200">
                                                                <HeartPulse
                                                                    className="h-3 w-3 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>{grant.patient.name}</span>
                                                            </span>

                                                            <span
                                                                className={cn(
                                                                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                                                    isExpired
                                                                        ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300'
                                                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
                                                                )}
                                                            >
                                                                {isExpired ? 'Expirada' : 'Ativa'}
                                                            </span>
                                                        </div>

                                                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                                            <span className="inline-flex items-center gap-1">
                                                                <Clock
                                                                    className="h-3 w-3 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                {grant.expiresAt
                                                                    ? `Expira em ${formatDateTime(grant.expiresAt)}`
                                                                    : 'Sem expiração'}
                                                            </span>
                                                        </div>

                                                        {grant.reason && (
                                                            <p className="rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                                                                {grant.reason}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setGrantToRevoke(grant)}
                                                    aria-label={`Revogar autorização de ${grant.grantee.name}`}
                                                    leftIcon={
                                                        <Trash2
                                                            className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                    className="text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 self-start sm:self-center shrink-0"
                                                >
                                                    Revogar
                                                </Button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}

                            <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={isBusy}
                                    onClick={onClose}
                                >
                                    Fechar
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <form
                            onSubmit={form.handleSubmit(onSubmit)}
                            noValidate
                            className="space-y-4"
                        >
                            {!canReadUsers && (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                                >
                                    Seu perfil não possui permissão para listar usuários ativos (
                                    <code className="font-mono">users:show</code>).
                                </div>
                            )}

                            {/* Section 1: Participants */}
                            <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                                <div className="flex items-center gap-2">
                                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                            Beneficiário e Paciente
                                        </h3>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Defina quem receberá o acesso e qual prontuário será
                                            liberado.
                                        </p>
                                    </div>
                                </div>

                                {fixedPatient && (
                                    <div className="flex items-center gap-2 rounded-xl border border-brand-200/80 bg-white px-3.5 py-2.5 text-xs dark:border-brand-800/60 dark:bg-slate-900">
                                        <HeartPulse
                                            className="h-4 w-4 text-brand-600 dark:text-brand-400 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="text-slate-500 dark:text-slate-400">
                                            Paciente selecionado:
                                        </span>
                                        <strong className="font-semibold text-slate-900 dark:text-white">
                                            {fixedPatient.name}
                                        </strong>
                                    </div>
                                )}

                                <div
                                    className={
                                        fixedPatient
                                            ? 'grid grid-cols-1 gap-3'
                                            : 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                                    }
                                >
                                    <div className="space-y-2">
                                        <input type="hidden" {...form.register('granteeUserId')} />
                                        {canReadUsers && usersError && (
                                            <div
                                                role="alert"
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                            >
                                                <span>{getApiErrorMessage(usersErrorObj)}</span>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => void refetchUsers()}
                                                >
                                                    Tentar novamente
                                                </Button>
                                            </div>
                                        )}
                                        <AsyncSearchCombobox
                                            label="Beneficiário (quem receberá acesso)"
                                            requiredMark
                                            disabled={!canReadUsers}
                                            minSearchLength={1}
                                            loading={
                                                loadingUsers ||
                                                isFetchingUsers ||
                                                (userSearch.trim().length > 0 &&
                                                    userSearch.trim() !== debouncedUserSearch)
                                            }
                                            searchValue={userSearch}
                                            onSearchChange={setUserSearch}
                                            selectedOption={selectedGrantee}
                                            onSelect={(option) => {
                                                setSelectedGrantee(option);
                                                form.setValue('granteeUserId', option?.id ?? '', {
                                                    shouldDirty: true,
                                                    shouldValidate: form.formState.isSubmitted,
                                                });
                                            }}
                                            options={usersList.map((u) => ({
                                                id: u.id,
                                                label: `${u.firstName} ${u.lastName}`.trim(),
                                                sublabel: u.email,
                                            }))}
                                            placeholder={
                                                canReadUsers
                                                    ? 'Digite o nome ou e-mail do usuário...'
                                                    : 'Lista de usuários indisponível'
                                            }
                                            emptyMessage="Nenhum usuário ativo encontrado."
                                            error={form.formState.errors.granteeUserId?.message}
                                            icon={
                                                <User className="h-3.5 w-3.5" aria-hidden="true" />
                                            }
                                        />
                                    </div>

                                    {fixedPatient ? (
                                        <input type="hidden" {...form.register('patientId')} />
                                    ) : (
                                        <div className="space-y-2">
                                            <input type="hidden" {...form.register('patientId')} />
                                            {canReadPatients && patientsError && (
                                                <div
                                                    role="alert"
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                                >
                                                    <span>
                                                        {getApiErrorMessage(patientsErrorObj)}
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => void refetchPatients()}
                                                    >
                                                        Tentar novamente
                                                    </Button>
                                                </div>
                                            )}
                                            <AsyncSearchCombobox
                                                label="Paciente alvo"
                                                requiredMark
                                                disabled={!canReadPatients}
                                                minSearchLength={1}
                                                loading={
                                                    loadingPatients ||
                                                    isFetchingPatients ||
                                                    (patientSearch.trim().length > 0 &&
                                                        patientSearch.trim() !==
                                                            debouncedPatientSearch)
                                                }
                                                searchValue={patientSearch}
                                                onSearchChange={setPatientSearch}
                                                selectedOption={selectedPatient}
                                                onSelect={(option) => {
                                                    setSelectedPatient(option);
                                                    form.setValue('patientId', option?.id ?? '', {
                                                        shouldDirty: true,
                                                        shouldValidate: form.formState.isSubmitted,
                                                    });
                                                }}
                                                options={patientsList.map((p) => ({
                                                    id: p.id,
                                                    label: getPatientDisplayName(p),
                                                    sublabel:
                                                        [
                                                            p.cpf ? `CPF: ${p.cpf}` : null,
                                                            p.phone || null,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ') || undefined,
                                                }))}
                                                placeholder={
                                                    canReadPatients
                                                        ? 'Digite nome, CPF completo ou telefone...'
                                                        : 'Lista de pacientes indisponível'
                                                }
                                                emptyMessage="Nenhum paciente encontrado."
                                                error={form.formState.errors.patientId?.message}
                                                icon={
                                                    <HeartPulse
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            />
                                        </div>
                                    )}
                                </div>
                            </section>

                            {/* Section 2: Expiration & Justification */}
                            <section className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                                <div className="flex items-center gap-2">
                                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                            Validade e Justificativa
                                        </h3>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Defina um prazo de expiração rápido ou personalizado e
                                            registre o motivo para auditoria.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                                        Duração da autorização
                                    </span>
                                    <div
                                        role="group"
                                        aria-label="Atalhos de expiração"
                                        className="flex flex-wrap gap-1.5"
                                    >
                                        {EXPIRATION_PRESET_OPTIONS.map((opt) => {
                                            const isActive = expirationPreset === opt.id;
                                            return (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    aria-pressed={isActive}
                                                    onClick={() =>
                                                        handleSelectExpirationPreset(
                                                            opt.id,
                                                            opt.hours,
                                                        )
                                                    }
                                                    className={cn(
                                                        'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                                                        isActive
                                                            ? 'border-brand-500 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div
                                    className={cn(
                                        'grid grid-cols-1 gap-3',
                                        hasExpiration && 'sm:grid-cols-2',
                                    )}
                                >
                                    {hasExpiration && (
                                        <Input
                                            label="Data e hora de expiração"
                                            type="datetime-local"
                                            requiredMark
                                            error={form.formState.errors.expiresAt?.message}
                                            {...expiresAtRegister}
                                            onChange={(e) => {
                                                void expiresAtRegister.onChange(e);
                                                setExpirationPreset('custom');
                                            }}
                                        />
                                    )}

                                    <Input
                                        label="Motivo / justificativa (opcional)"
                                        placeholder="Ex.: Cobertura de atendimento, segunda opinião clínica..."
                                        maxLength={300}
                                        error={form.formState.errors.reason?.message}
                                        {...form.register('reason')}
                                    />
                                </div>
                            </section>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={isBusy}
                                    onClick={() => setActiveTab('list')}
                                >
                                    Voltar para lista
                                </Button>

                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={!canReadUsers || !canReadPatients}
                                    loading={createGrantMutation.isPending}
                                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Conceder acesso
                                </Button>
                            </div>
                        </form>
                    )}
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(grantToRevoke)}
                onClose={() => setGrantToRevoke(null)}
                onConfirm={handleConfirmRevoke}
                title="Revogar autorização de acesso?"
                description="O usuário perderá imediatamente a autorização pontual para visualizar este prontuário."
                confirmLabel="Confirmar revogação"
                variant="danger"
                loading={revokeGrantMutation.isPending}
            >
                {grantToRevoke && (
                    <p>
                        Deseja revogar o acesso de{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white">
                            {grantToRevoke.grantee.name}
                        </strong>{' '}
                        ao prontuário de{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white">
                            {grantToRevoke.patient.name}
                        </strong>
                        ?
                    </p>
                )}
            </ConfirmDialog>
        </>
    );
}

export function PatientAccessGrantsModal({
    open,
    onClose,
    fixedPatient,
}: PatientAccessGrantsModalProps) {
    if (!open) return null;
    return (
        <PatientAccessGrantsModalContent
            key={fixedPatient?.id ?? 'global'}
            onClose={onClose}
            fixedPatient={fixedPatient}
        />
    );
}
