import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useUsersList } from '@/features/users/api/usersQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { Building2, Clock, Globe, Loader2, Plus, ShieldCheck, Trash2, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    useClinicalEvolutionGrants,
    useCreateClinicalEvolutionGrant,
    useRevokeClinicalEvolutionGrant,
} from '../../api/patientsQueries';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiClinicalEvolutionGrant,
    ClinicalEvolutionGrantScopeType,
    ClinicalEvolutionGrantTargetType,
} from '../../types';
import { fromDateTimeLocalInputValue } from '../../utils/clinicalEvolutions';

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

interface BackendGrantValidationErrorResponse {
    errors?: Array<{ field?: string; message?: string }>;
}

interface EvolutionGrantsModalProps {
    open: boolean;
    patientId: string;
    patientDisplayName: string;
    departments: readonly ApiClinicalEvolutionDepartmentOption[];
    onClose: () => void;
}

export function EvolutionGrantsModal({
    open,
    patientId,
    patientDisplayName,
    departments,
    onClose,
}: EvolutionGrantsModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canReadUsers = can('users:show');
    const [includeExpired, setIncludeExpired] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const debouncedUserSearch = useDebounce(userSearch.trim(), 300);
    const [nowMs] = useState(() => Date.now());
    const [grantToRevoke, setGrantToRevoke] = useState<ApiClinicalEvolutionGrant | null>(null);

    const {
        data: usersData,
        isLoading: loadingUsers,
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
        open && canReadUsers,
    );
    const usersList = usersData?.users ?? [];

    const {
        data: grants = [],
        dataUpdatedAt: grantsUpdatedAt,
        isLoading: loadingGrants,
        isError: grantsError,
        error: grantsErrorObj,
        refetch: refetchGrants,
    } = useClinicalEvolutionGrants({ patientId, includeExpired }, open);

    const createGrantMutation = useCreateClinicalEvolutionGrant(patientId);
    const revokeGrantMutation = useRevokeClinicalEvolutionGrant(patientId);

    const isBusy = createGrantMutation.isPending || revokeGrantMutation.isPending;
    const referenceNowMs = grantsUpdatedAt > 0 ? grantsUpdatedAt : nowMs;

    const form = useForm<GrantFormValues>({
        resolver: zodResolver(grantFormSchema),
        defaultValues: GRANT_FORM_DEFAULT_VALUES,
    });

    const handleCloseModal = () => {
        if (isBusy) return;
        form.reset(GRANT_FORM_DEFAULT_VALUES);
        setUserSearch('');
        setGrantToRevoke(null);
        onClose();
    };

    useEffect(() => {
        if (!open) {
            form.reset(GRANT_FORM_DEFAULT_VALUES);
        }
    }, [open, form]);

    const scopeType = useWatch({ control: form.control, name: 'scopeType' });
    const targetType = useWatch({ control: form.control, name: 'targetType' });
    const hasExpiration = useWatch({ control: form.control, name: 'hasExpiration' });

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
            addToast({
                variant: 'success',
                title: 'Autorização de leitura concedida',
                description: 'A permissão de visualização foi registrada na auditoria.',
            });
        } catch (err) {
            if (axios.isAxiosError<BackendGrantValidationErrorResponse>(err)) {
                const fieldErrors = err.response?.data?.errors;
                if (Array.isArray(fieldErrors)) {
                    for (const item of fieldErrors) {
                        if (!item.field || !item.message) continue;
                        const fieldName = item.field as keyof GrantFormValues;
                        if (GRANT_FORM_FIELDS.has(fieldName)) {
                            form.setError(fieldName, { type: 'server', message: item.message });
                        }
                    }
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

    return (
        <>
            <Modal
                open={open}
                onClose={handleCloseModal}
                dismissible={!isBusy}
                title="Autorizações de leitura de evoluções"
                description={`Conceda ou revogue acesso de leitura (somente visualização) para evoluções de outro profissional ou departamento. Paciente atual: ${patientDisplayName}.`}
                size="lg"
            >
                <div className="space-y-6">
                    <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        noValidate
                        className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                Nova concessão (somente leitura)
                            </h3>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-300">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Sem permissão de edição</span>
                            </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                    Abrangência
                                </span>
                                <div
                                    role="group"
                                    aria-label="Abrangência da autorização"
                                    className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
                                >
                                    {(
                                        [
                                            ['patient', 'Este paciente'],
                                            ['global', 'Todos pacientes'],
                                        ] as const satisfies readonly [
                                            ClinicalEvolutionGrantScopeType,
                                            string,
                                        ][]
                                    ).map(([val, label]) => (
                                        <button
                                            key={val}
                                            type="button"
                                            aria-pressed={scopeType === val}
                                            onClick={() =>
                                                form.setValue('scopeType', val, {
                                                    shouldDirty: true,
                                                })
                                            }
                                            className={cn(
                                                'min-h-8.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                scopeType === val
                                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                    Alvo liberado
                                </span>
                                <div
                                    role="group"
                                    aria-label="Tipo de alvo liberado"
                                    className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
                                >
                                    {(
                                        [
                                            ['author', 'Por profissional'],
                                            ['department', 'Por departamento'],
                                        ] as const satisfies readonly [
                                            ClinicalEvolutionGrantTargetType,
                                            string,
                                        ][]
                                    ).map(([val, label]) => (
                                        <button
                                            key={val}
                                            type="button"
                                            aria-pressed={targetType === val}
                                            onClick={() => {
                                                form.setValue('targetType', val, {
                                                    shouldDirty: true,
                                                });
                                                if (val === 'author') {
                                                    form.setValue('targetDepartmentId', '', {
                                                        shouldDirty: false,
                                                    });
                                                } else {
                                                    form.setValue('targetAuthorId', '', {
                                                        shouldDirty: false,
                                                    });
                                                }
                                                form.clearErrors([
                                                    'targetAuthorId',
                                                    'targetDepartmentId',
                                                ]);
                                            }}
                                            className={cn(
                                                'min-h-8.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                targetType === val
                                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {!canReadUsers ? (
                            <div
                                role="alert"
                                className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                            >
                                Seu perfil não possui permissão para listar usuários ativos (
                                <code className="font-mono">users:show</code>). Solicite ao
                                administrador para selecionar beneficiários ou autores alvo.
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <SearchInput
                                    surface="subtle"
                                    value={userSearch}
                                    maxLength={100}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Filtrar profissionais ativos por nome ou e-mail..."
                                    aria-label="Filtrar profissionais ativos"
                                />
                                {usersError && (
                                    <div
                                        role="alert"
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                    >
                                        <span>
                                            Erro ao carregar profissionais:{' '}
                                            {getApiErrorMessage(usersErrorObj)}
                                        </span>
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
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Select
                                label="Beneficiário (quem receberá acesso)"
                                requiredMark
                                disabled={!canReadUsers || loadingUsers}
                                error={form.formState.errors.granteeUserId?.message}
                                {...form.register('granteeUserId')}
                            >
                                <option value="">
                                    {!canReadUsers
                                        ? 'Lista de profissionais indisponível'
                                        : loadingUsers
                                          ? 'Carregando profissionais...'
                                          : 'Selecione o profissional...'}
                                </option>
                                {usersList.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {`${u.firstName} ${u.lastName}`.trim()} ({u.email})
                                    </option>
                                ))}
                            </Select>

                            {targetType === 'author' ? (
                                <Select
                                    label="Evoluções do profissional"
                                    requiredMark
                                    disabled={!canReadUsers || loadingUsers}
                                    error={form.formState.errors.targetAuthorId?.message}
                                    {...form.register('targetAuthorId')}
                                >
                                    <option value="">
                                        {!canReadUsers
                                            ? 'Lista de profissionais indisponível'
                                            : loadingUsers
                                              ? 'Carregando profissionais...'
                                              : 'Selecione o autor alvo...'}
                                    </option>
                                    {usersList.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.firstName} ${u.lastName}`.trim()} ({u.email})
                                        </option>
                                    ))}
                                </Select>
                            ) : (
                                <Select
                                    label="Evoluções do departamento"
                                    requiredMark
                                    error={form.formState.errors.targetDepartmentId?.message}
                                    {...form.register('targetDepartmentId')}
                                >
                                    <option value="">Selecione o departamento...</option>
                                    {departments.map((dept) => (
                                        <option key={dept.id} value={dept.id}>
                                            {dept.name}
                                        </option>
                                    ))}
                                </Select>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-start">
                            <div className="space-y-2">
                                <label className="inline-flex min-h-10 items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={hasExpiration}
                                        onChange={(e) => {
                                            const checked = e.target.checked;
                                            form.setValue('hasExpiration', checked, {
                                                shouldDirty: true,
                                            });
                                            if (!checked) {
                                                form.setValue('expiresAt', '');
                                                form.clearErrors('expiresAt');
                                            }
                                        }}
                                        className="h-4 w-4 rounded border-slate-300 accent-brand-700"
                                    />
                                    <span>Definir data de expiração (opcional)</span>
                                </label>
                                {hasExpiration && (
                                    <Input
                                        label="Expira em"
                                        type="datetime-local"
                                        requiredMark
                                        error={form.formState.errors.expiresAt?.message}
                                        {...form.register('expiresAt')}
                                    />
                                )}
                            </div>
                            <Input
                                label="Motivo / justificativa (opcional)"
                                placeholder="Ex.: Interconsulta cardiológica, cobertura de plantão..."
                                maxLength={300}
                                error={form.formState.errors.reason?.message}
                                {...form.register('reason')}
                            />
                        </div>

                        <div className="flex justify-end pt-1">
                            <Button
                                type="submit"
                                size="sm"
                                loading={createGrantMutation.isPending}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Conceder leitura
                            </Button>
                        </div>
                    </form>

                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                {includeExpired
                                    ? 'Concessões registradas para este contexto'
                                    : 'Concessões ativas para este contexto'}{' '}
                                ({grants.length})
                            </h3>
                            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={includeExpired}
                                    onChange={(e) => setIncludeExpired(e.target.checked)}
                                    className="h-3.5 w-3.5 rounded border-slate-300 accent-brand-700"
                                />
                                <span>Exibir expiradas</span>
                            </label>
                        </div>

                        {loadingGrants ? (
                            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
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
                            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhuma concessão de leitura encontrada.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                                {grants.map((grant) => {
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
                                            className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between text-xs"
                                        >
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                                                        <User
                                                            className="h-3.5 w-3.5 text-slate-400 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{grant.grantee.name}</span>
                                                    </span>
                                                    <span className="text-slate-400" aria-hidden="true">
                                                        →
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                        {grant.targetType === 'department' && (
                                                            <Building2
                                                                className="h-3 w-3 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        <span>{targetLabel}</span>
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                                                        {grant.scopeType === 'global' ? (
                                                            <>
                                                                <Globe
                                                                    className="h-3 w-3 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>Todos os pacientes</span>
                                                            </>
                                                        ) : (
                                                            <span>
                                                                Paciente:{' '}
                                                                {grant.patient?.displayName}
                                                            </span>
                                                        )}
                                                    </span>
                                                    {isExpired && (
                                                        <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                                            Expirada
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                                    <span className="inline-flex items-center gap-1">
                                                        <Clock
                                                            className="h-3 w-3 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        {grant.expiresAt
                                                            ? `Expira: ${formatDateTime(grant.expiresAt)}`
                                                            : 'Sem expiração'}
                                                    </span>
                                                    {grant.reason && (
                                                        <span className="font-sans truncate max-w-72">
                                                            · {grant.reason}
                                                        </span>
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
                                                className="text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 self-start sm:self-auto shrink-0"
                                            >
                                                Revogar
                                            </Button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={handleCloseModal}
                        >
                            Fechar
                        </Button>
                    </div>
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
