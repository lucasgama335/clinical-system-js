import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useClinicalEvolutionGrants,
    useCreateClinicalEvolutionGrant,
    useRevokeClinicalEvolutionGrant,
} from '@/features/patients/api/clinicalEvolutionsApi';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiClinicalEvolutionGrant,
    ClinicalEvolutionGrantScopeType,
    ClinicalEvolutionGrantTargetType,
} from '@/features/patients/types';
import { fromDateTimeLocalInputValue } from '@/features/patients/utils/clinicalEvolutions';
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
    Building2,
    CalendarClock,
    Clock,
    Eye,
    Globe,
    Layers,
    Loader2,
    Plus,
    ShieldCheck,
    Trash2,
    User,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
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
        granteeUserId: z.string().trim().min(1, 'Selecione o profissional beneficiário.'),
        scopeType: z.enum(['patient', 'global']),
        targetType: z.enum(['author', 'department']),
        targetAuthorId: z.string().trim(),
        targetDepartmentId: z.string().trim(),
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
        if (data.targetType === 'author') {
            if (!data.targetAuthorId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetAuthorId'],
                    message: 'Selecione o profissional autor alvo.',
                });
            } else if (data.targetAuthorId === data.granteeUserId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetAuthorId'],
                    message: 'O beneficiário e o autor alvo devem ser profissionais diferentes.',
                });
            }
        }
        if (data.targetType === 'department' && !data.targetDepartmentId) {
            ctx.addIssue({
                code: 'custom',
                path: ['targetDepartmentId'],
                message: 'Selecione o departamento alvo.',
            });
        }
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
const GRANT_FORM_DEFAULT_VALUES: GrantFormValues = {
    granteeUserId: '',
    scopeType: 'patient',
    targetType: 'author',
    targetAuthorId: '',
    targetDepartmentId: '',
    hasExpiration: false,
    expiresAt: '',
    reason: '',
};
const GRANT_FORM_FIELDS = new Set<keyof GrantFormValues>([
    'granteeUserId',
    'targetAuthorId',
    'targetDepartmentId',
    'expiresAt',
    'reason',
]);
interface EvolutionGrantsModalProps {
    open: boolean;
    patientId: string;
    patientDisplayName: string;
    departments: readonly ApiClinicalEvolutionDepartmentOption[];
    onClose: () => void;
}
function EvolutionGrantsModalContent({
    patientId,
    patientDisplayName,
    departments,
    onClose,
}: Omit<EvolutionGrantsModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canReadUsers = can(PERMISSIONS.USERS_SHOW);
    const [activeTab, setActiveTab] = useState<ModalTab>('list');
    const [listSearch, setListSearch] = useState('');
    const [includeExpired, setIncludeExpired] = useState(false);
    const [expirationPreset, setExpirationPreset] = useState<ExpirationPreset>('never');
    const [granteeSearch, setGranteeSearch] = useState('');
    const [authorSearch, setAuthorSearch] = useState('');
    const [deptSearch, setDeptSearch] = useState('');
    const [selectedGrantee, setSelectedGrantee] = useState<AsyncSearchComboboxOption | null>(null);
    const [selectedAuthor, setSelectedAuthor] = useState<AsyncSearchComboboxOption | null>(null);
    const debouncedGranteeSearch = useDebounce(granteeSearch.trim(), 300);
    const debouncedAuthorSearch = useDebounce(authorSearch.trim(), 300);
    const [nowMs] = useState(() => Date.now());
    const [grantToRevoke, setGrantToRevoke] = useState<ApiClinicalEvolutionGrant | null>(null);
    const form = useForm<GrantFormValues>({
        resolver: zodResolver(grantFormSchema),
        defaultValues: GRANT_FORM_DEFAULT_VALUES,
    });
    const scopeType = useWatch({ control: form.control, name: 'scopeType' });
    const targetType = useWatch({ control: form.control, name: 'targetType' });
    const watchedTargetDeptId = useWatch({ control: form.control, name: 'targetDepartmentId' });
    const hasExpiration = useWatch({ control: form.control, name: 'hasExpiration' });

    const selectedDepartmentOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!watchedTargetDeptId) return null;
        const matched = departments.find((d) => d.id === watchedTargetDeptId);
        if (!matched) return null;
        return { id: matched.id, label: matched.name };
    }, [departments, watchedTargetDeptId]);

    const filteredDepartmentOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(deptSearch);
        if (!needle) return [];
        return departments
            .filter((d) => normalizeTextForSearch(d.name).includes(needle))
            .map((d) => ({ id: d.id, label: d.name }));
    }, [departments, deptSearch]);

    const {
        data: granteeUsersData,
        isLoading: loadingGranteeUsers,
        isFetching: isFetchingGranteeUsers,
        isError: granteeUsersError,
        error: granteeUsersErrorObj,
        refetch: refetchGranteeUsers,
    } = useUsersList(
        {
            page: 1,
            limit: 100,
            ...(debouncedGranteeSearch ? { search: debouncedGranteeSearch } : {}),
            isActive: true,
        },
        canReadUsers && debouncedGranteeSearch.length > 0,
    );
    const granteeUsersList =
        debouncedGranteeSearch.length > 0 ? (granteeUsersData?.users ?? []) : [];
    const {
        data: authorUsersData,
        isLoading: loadingAuthorUsers,
        isFetching: isFetchingAuthorUsers,
        isError: authorUsersError,
        error: authorUsersErrorObj,
        refetch: refetchAuthorUsers,
    } = useUsersList(
        {
            page: 1,
            limit: 100,
            ...(debouncedAuthorSearch ? { search: debouncedAuthorSearch } : {}),
            isActive: true,
        },
        canReadUsers && targetType === 'author' && debouncedAuthorSearch.length > 0,
    );
    const authorUsersList = debouncedAuthorSearch.length > 0 ? (authorUsersData?.users ?? []) : [];
    const {
        data: grants = [],
        dataUpdatedAt: grantsUpdatedAt,
        isLoading: loadingGrants,
        isError: grantsError,
        error: grantsErrorObj,
        refetch: refetchGrants,
    } = useClinicalEvolutionGrants({ patientId, includeExpired }, true);
    const createGrantMutation = useCreateClinicalEvolutionGrant(patientId);
    const revokeGrantMutation = useRevokeClinicalEvolutionGrant(patientId);
    const isBusy = createGrantMutation.isPending || revokeGrantMutation.isPending;
    const referenceNowMs = grantsUpdatedAt > 0 ? grantsUpdatedAt : nowMs;
    const normalizedSearch = listSearch.trim().toLowerCase();
    const filteredGrants = normalizedSearch
        ? grants.filter((g) => {
              const targetText =
                  g.targetType === 'author'
                      ? (g.targetAuthor?.name ?? '')
                      : (g.targetDepartment?.name ?? '');
              return (
                  g.grantee.name.toLowerCase().includes(normalizedSearch) ||
                  targetText.toLowerCase().includes(normalizedSearch) ||
                  (g.patient?.displayName ?? '').toLowerCase().includes(normalizedSearch) ||
                  (g.reason ?? '').toLowerCase().includes(normalizedSearch)
              );
          })
        : grants;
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
                patientId: values.scopeType === 'patient' ? patientId : null,
                targetType: values.targetType,
                targetAuthorId: values.targetType === 'author' ? values.targetAuthorId : null,
                targetDepartmentId:
                    values.targetType === 'department' ? values.targetDepartmentId : null,
                expiresAt:
                    values.hasExpiration && values.expiresAt
                        ? (fromDateTimeLocalInputValue(values.expiresAt) ?? null)
                        : null,
                reason: values.reason ? values.reason : null,
            });
            form.reset({
                ...GRANT_FORM_DEFAULT_VALUES,
                scopeType: values.scopeType,
                targetType: values.targetType,
            });
            setSelectedGrantee(null);
            setSelectedAuthor(null);
            setGranteeSearch('');
            setAuthorSearch('');
            setDeptSearch('');
            setExpirationPreset('never');
            setActiveTab('list');
            addToast({
                variant: 'success',
                title: 'Autorização de leitura concedida',
                description: 'A permissão de visualização foi registrada na auditoria.',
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
                patientId: grantToRevoke.patient?.id ?? null,
                scopeType: grantToRevoke.scopeType,
            });
            addToast({
                variant: 'info',
                title: 'Autorização revogada',
                description: 'O acesso delegado de leitura foi removido imediatamente.',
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
                title="Autorizações de leitura de evoluções"
                description={`Conceda ou revogue acesso de leitura (somente visualização) para evoluções de outro profissional ou departamento. Paciente atual: ${patientDisplayName}.`}
                size="xl"
            >
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                            role="tablist"
                            aria-label="Seções de autorizações de evoluções"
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
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                            <Eye
                                className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400"
                                aria-hidden="true"
                            />
                            <span>Somente visualização (sem edição)</span>
                        </span>
                    </div>
                    {activeTab === 'list' ? (
                        <div className="space-y-4">
                            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                                <SearchInput
                                    surface="subtle"
                                    containerClassName="flex-1 min-w-[200px]"
                                    className="min-h-10"
                                    value={listSearch}
                                    onChange={(e) => setListSearch(e.target.value)}
                                    placeholder="Filtrar por profissional, departamento ou motivo..."
                                    aria-label="Filtrar lista de concessões de leitura"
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
                                    <span>Carregando concessões...</span>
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
                                    icon={<Eye className="h-6 w-6" aria-hidden="true" />}
                                    title="Nenhuma concessão de leitura encontrada"
                                    description="Compartilhe evoluções clínicas de um profissional ou departamento em modo somente leitura."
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
                                            Conceder primeira leitura
                                        </Button>
                                    }
                                />
                            ) : filteredGrants.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center space-y-2 dark:border-slate-800">
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Nenhuma concessão corresponde ao filtro informado.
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
                                        const targetLabel =
                                            grant.targetType === 'author'
                                                ? `Autor: ${grant.targetAuthor?.name ?? 'Profissional'}`
                                                : `Depto: ${grant.targetDepartment?.name ?? 'Departamento'}`;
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
                                                            <Eye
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
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium',
                                                                    grant.targetType ===
                                                                        'department'
                                                                        ? 'border-violet-200/80 bg-violet-50 text-violet-800 dark:border-violet-800/60 dark:bg-violet-950/50 dark:text-violet-200'
                                                                        : 'border-sky-200/80 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-200',
                                                                )}
                                                            >
                                                                {grant.targetType ===
                                                                'department' ? (
                                                                    <Building2
                                                                        className="h-3 w-3 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                ) : (
                                                                    <User
                                                                        className="h-3 w-3 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                )}
                                                                <span>{targetLabel}</span>
                                                            </span>
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                                                                    grant.scopeType === 'global'
                                                                        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
                                                                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                                )}
                                                            >
                                                                {grant.scopeType === 'global' ? (
                                                                    <>
                                                                        <Globe
                                                                            className="h-3 w-3 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span>
                                                                            Todos os pacientes
                                                                        </span>
                                                                    </>
                                                                ) : (
                                                                    <span>
                                                                        Paciente:{' '}
                                                                        {grant.patient?.displayName}
                                                                    </span>
                                                                )}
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
                                    <code className="font-mono">users:show</code>). Solicite ao
                                    administrador para selecionar beneficiários ou autores alvo.
                                </div>
                            )}
                            <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                                <div className="flex items-center gap-2">
                                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                            Abrangência e Tipo de Alvo
                                        </h3>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Defina se a leitura vale apenas para este paciente e se
                                            libera um profissional ou departamento inteiro.
                                        </p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                                            Abrangência
                                        </span>
                                        <div
                                            role="group"
                                            aria-label="Abrangência da autorização"
                                            className="grid grid-cols-2 gap-1.5"
                                        >
                                            {(
                                                [
                                                    {
                                                        val: 'patient' as ClinicalEvolutionGrantScopeType,
                                                        label: 'Este paciente',
                                                        icon: User,
                                                    },
                                                    {
                                                        val: 'global' as ClinicalEvolutionGrantScopeType,
                                                        label: 'Todos pacientes',
                                                        icon: Globe,
                                                    },
                                                ] as const
                                            ).map((item) => {
                                                const Icon = item.icon;
                                                const selected = scopeType === item.val;
                                                return (
                                                    <button
                                                        key={item.val}
                                                        type="button"
                                                        aria-pressed={selected}
                                                        onClick={() =>
                                                            form.setValue('scopeType', item.val, {
                                                                shouldDirty: true,
                                                            })
                                                        }
                                                        className={cn(
                                                            'flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer',
                                                            selected
                                                                ? 'border-brand-500 bg-white text-brand-700 ring-1 ring-brand-500/30 shadow-xs dark:border-brand-400 dark:bg-slate-900 dark:text-brand-300'
                                                                : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400 dark:hover:bg-slate-900',
                                                        )}
                                                    >
                                                        <Icon
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{item.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                                            Alvo liberado
                                        </span>
                                        <div
                                            role="group"
                                            aria-label="Tipo de alvo liberado"
                                            className="grid grid-cols-2 gap-1.5"
                                        >
                                            {(
                                                [
                                                    {
                                                        val: 'author' as ClinicalEvolutionGrantTargetType,
                                                        label: 'Por profissional',
                                                        icon: User,
                                                    },
                                                    {
                                                        val: 'department' as ClinicalEvolutionGrantTargetType,
                                                        label: 'Por departamento',
                                                        icon: Building2,
                                                    },
                                                ] as const
                                            ).map((item) => {
                                                const Icon = item.icon;
                                                const selected = targetType === item.val;
                                                return (
                                                    <button
                                                        key={item.val}
                                                        type="button"
                                                        aria-pressed={selected}
                                                        onClick={() => {
                                                            form.setValue('targetType', item.val, {
                                                                shouldDirty: true,
                                                            });
                                                            if (item.val === 'author') {
                                                                form.setValue(
                                                                    'targetDepartmentId',
                                                                    '',
                                                                    { shouldDirty: false },
                                                                );
                                                                setDeptSearch('');
                                                            } else {
                                                                form.setValue(
                                                                    'targetAuthorId',
                                                                    '',
                                                                    { shouldDirty: false },
                                                                );
                                                                setSelectedAuthor(null);
                                                                setAuthorSearch('');
                                                            }
                                                            form.clearErrors([
                                                                'targetAuthorId',
                                                                'targetDepartmentId',
                                                            ]);
                                                        }}
                                                        className={cn(
                                                            'flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer',
                                                            selected
                                                                ? 'border-brand-500 bg-white text-brand-700 ring-1 ring-brand-500/30 shadow-xs dark:border-brand-400 dark:bg-slate-900 dark:text-brand-300'
                                                                : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400 dark:hover:bg-slate-900',
                                                        )}
                                                    >
                                                        <Icon
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{item.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </section>
                            <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                                <div className="flex items-center gap-2">
                                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                            Beneficiário e Origem das Evoluções
                                        </h3>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Selecione quem receberá a permissão de leitura e de qual
                                            autor ou departamento.
                                        </p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-start">
                                    <div className="space-y-2">
                                        <input type="hidden" {...form.register('granteeUserId')} />
                                        {canReadUsers && granteeUsersError && (
                                            <div
                                                role="alert"
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                            >
                                                <span>
                                                    Erro ao carregar profissionais:{' '}
                                                    {getApiErrorMessage(granteeUsersErrorObj)}
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => void refetchGranteeUsers()}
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
                                                loadingGranteeUsers ||
                                                isFetchingGranteeUsers ||
                                                (granteeSearch.trim().length > 0 &&
                                                    granteeSearch.trim() !== debouncedGranteeSearch)
                                            }
                                            searchValue={granteeSearch}
                                            onSearchChange={setGranteeSearch}
                                            selectedOption={selectedGrantee}
                                            onSelect={(option) => {
                                                setSelectedGrantee(option);
                                                form.setValue('granteeUserId', option?.id ?? '', {
                                                    shouldDirty: true,
                                                    shouldValidate: form.formState.isSubmitted,
                                                });
                                            }}
                                            options={granteeUsersList.map((u) => ({
                                                id: u.id,
                                                label: `${u.firstName} ${u.lastName}`.trim(),
                                                sublabel: u.email,
                                            }))}
                                            placeholder={
                                                canReadUsers
                                                    ? 'Digite nome ou e-mail do profissional...'
                                                    : 'Lista de profissionais indisponível'
                                            }
                                            emptyMessage="Nenhum profissional ativo encontrado."
                                            error={form.formState.errors.granteeUserId?.message}
                                            icon={
                                                <User className="h-3.5 w-3.5" aria-hidden="true" />
                                            }
                                        />
                                    </div>
                                    {targetType === 'author' ? (
                                        <div className="space-y-2">
                                            <input
                                                type="hidden"
                                                {...form.register('targetAuthorId')}
                                            />
                                            {canReadUsers && authorUsersError && (
                                                <div
                                                    role="alert"
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                                >
                                                    <span>
                                                        Erro ao carregar profissionais:{' '}
                                                        {getApiErrorMessage(authorUsersErrorObj)}
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => void refetchAuthorUsers()}
                                                    >
                                                        Tentar novamente
                                                    </Button>
                                                </div>
                                            )}
                                            <AsyncSearchCombobox
                                                label="Evoluções do profissional"
                                                requiredMark
                                                disabled={!canReadUsers}
                                                minSearchLength={1}
                                                loading={
                                                    loadingAuthorUsers ||
                                                    isFetchingAuthorUsers ||
                                                    (authorSearch.trim().length > 0 &&
                                                        authorSearch.trim() !==
                                                            debouncedAuthorSearch)
                                                }
                                                searchValue={authorSearch}
                                                onSearchChange={setAuthorSearch}
                                                selectedOption={selectedAuthor}
                                                onSelect={(option) => {
                                                    setSelectedAuthor(option);
                                                    form.setValue(
                                                        'targetAuthorId',
                                                        option?.id ?? '',
                                                        {
                                                            shouldDirty: true,
                                                            shouldValidate:
                                                                form.formState.isSubmitted,
                                                        },
                                                    );
                                                }}
                                                options={authorUsersList.map((u) => ({
                                                    id: u.id,
                                                    label: `${u.firstName} ${u.lastName}`.trim(),
                                                    sublabel: u.email,
                                                }))}
                                                placeholder={
                                                    canReadUsers
                                                        ? 'Digite nome ou e-mail do autor...'
                                                        : 'Lista de profissionais indisponível'
                                                }
                                                emptyMessage="Nenhum profissional ativo encontrado."
                                                error={
                                                    form.formState.errors.targetAuthorId?.message
                                                }
                                                icon={
                                                    <User
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            />
                                        </div>
                                    ) : (
                                        <div>
                                            <input
                                                type="hidden"
                                                {...form.register('targetDepartmentId')}
                                            />
                                            <AsyncSearchCombobox
                                                label="Evoluções do departamento"
                                                requiredMark
                                                minSearchLength={1}
                                                searchValue={deptSearch}
                                                onSearchChange={setDeptSearch}
                                                selectedOption={selectedDepartmentOption}
                                                onSelect={(option) =>
                                                    form.setValue(
                                                        'targetDepartmentId',
                                                        option?.id ?? '',
                                                        {
                                                            shouldDirty: true,
                                                            shouldValidate:
                                                                form.formState.isSubmitted,
                                                        },
                                                    )
                                                }
                                                options={filteredDepartmentOptions}
                                                placeholder="Digite o departamento..."
                                                emptyMessage="Nenhum departamento encontrado."
                                                error={
                                                    form.formState.errors.targetDepartmentId
                                                        ?.message
                                                }
                                                icon={
                                                    <Building2
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            />
                                        </div>
                                    )}
                                </div>
                            </section>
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
                                            Escolha um prazo rápido ou personalizado e informe o
                                            motivo da concessão.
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
                                        placeholder="Ex.: Interconsulta cardiológica, cobertura de plantão..."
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
                                    loading={createGrantMutation.isPending}
                                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Conceder leitura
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
                title="Revogar autorização de leitura?"
                description="O profissional perderá imediatamente o acesso de leitura concedido por esta regra."
                confirmLabel="Confirmar revogação"
                variant="danger"
                loading={revokeGrantMutation.isPending}
            >
                {grantToRevoke && (
                    <p>
                        Deseja revogar a autorização de leitura para{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white">
                            {grantToRevoke.grantee.name}
                        </strong>
                        ?
                    </p>
                )}
            </ConfirmDialog>
        </>
    );
}
export function EvolutionGrantsModal({
    open,
    patientId,
    patientDisplayName,
    departments,
    onClose,
}: EvolutionGrantsModalProps) {
    if (!open) return null;
    return (
        <EvolutionGrantsModalContent
            key={patientId}
            patientId={patientId}
            patientDisplayName={patientDisplayName}
            departments={departments}
            onClose={onClose}
        />
    );
}
