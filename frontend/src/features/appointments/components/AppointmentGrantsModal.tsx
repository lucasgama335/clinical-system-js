import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useUsersList } from '@/features/users/api/usersQueries';
import { getApiErrorMessage, getApiValidationErrors } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import { Clock, Loader2, Plus, ShieldCheck, Trash2, User } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    useAppointmentGrants,
    useCreateAppointmentGrant,
    useRevokeAppointmentGrant,
} from '../api/appointmentsApi';
import type { ApiAppointmentGrant, AppointmentGrantAccessLevel } from '../types';
import { fromDateTimeLocalInputValue } from '../utils/scheduleUtils';

const grantFormSchema = z
    .object({
        granteeUserId: z.string().trim().min(1, 'Selecione o usuário beneficiário.'),
        targetProfessionalId: z.string().trim().min(1, 'Selecione o profissional da agenda alvo.'),
        accessLevel: z.enum(['read', 'manage']),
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
        if (
            data.granteeUserId &&
            data.targetProfessionalId &&
            data.granteeUserId === data.targetProfessionalId
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['targetProfessionalId'],
                message: 'O beneficiário e o profissional da agenda devem ser usuários diferentes.',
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
    targetProfessionalId: '',
    accessLevel: 'read',
    hasExpiration: false,
    expiresAt: '',
    reason: '',
};

const GRANT_FORM_FIELDS = new Set<keyof GrantFormValues>([
    'granteeUserId',
    'targetProfessionalId',
    'accessLevel',
    'expiresAt',
    'reason',
]);

interface AppointmentGrantsModalProps {
    open: boolean;
    onClose: () => void;
}

function AppointmentGrantsModalContent({ onClose }: { onClose: () => void }) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canReadUsers = can(PERMISSIONS.USERS_SHOW);

    const [includeExpired, setIncludeExpired] = useState(false);
    const [granteeSearch, setGranteeSearch] = useState('');
    const [targetSearch, setTargetSearch] = useState('');
    const debouncedGranteeSearch = useDebounce(granteeSearch.trim(), 300);
    const debouncedTargetSearch = useDebounce(targetSearch.trim(), 300);
    const [nowMs] = useState(() => Date.now());
    const [grantToRevoke, setGrantToRevoke] = useState<ApiAppointmentGrant | null>(null);

    const {
        data: granteeUsersData,
        isLoading: loadingGranteeUsers,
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
        canReadUsers,
    );
    const granteeUsersList = granteeUsersData?.users ?? [];

    const {
        data: targetUsersData,
        isLoading: loadingTargetUsers,
        isError: targetUsersError,
        error: targetUsersErrorObj,
        refetch: refetchTargetUsers,
    } = useUsersList(
        {
            page: 1,
            limit: 100,
            ...(debouncedTargetSearch ? { search: debouncedTargetSearch } : {}),
            isActive: true,
        },
        canReadUsers,
    );
    const targetUsersList = targetUsersData?.users ?? [];

    const {
        data: grants = [],
        dataUpdatedAt: grantsUpdatedAt,
        isLoading: loadingGrants,
        isError: grantsError,
        error: grantsErrorObj,
        refetch: refetchGrants,
    } = useAppointmentGrants({ includeExpired }, true);

    const createGrantMutation = useCreateAppointmentGrant();
    const revokeGrantMutation = useRevokeAppointmentGrant();

    const isBusy = createGrantMutation.isPending || revokeGrantMutation.isPending;
    const referenceNowMs = grantsUpdatedAt > 0 ? grantsUpdatedAt : nowMs;

    const form = useForm<GrantFormValues>({
        resolver: zodResolver(grantFormSchema),
        defaultValues: GRANT_FORM_DEFAULT_VALUES,
    });

    const accessLevel = useWatch({ control: form.control, name: 'accessLevel' });
    const hasExpiration = useWatch({ control: form.control, name: 'hasExpiration' });

    const onSubmit = async (values: GrantFormValues) => {
        try {
            await createGrantMutation.mutateAsync({
                granteeUserId: values.granteeUserId,
                targetProfessionalId: values.targetProfessionalId,
                accessLevel: values.accessLevel,
                expiresAt:
                    values.hasExpiration && values.expiresAt
                        ? (fromDateTimeLocalInputValue(values.expiresAt) ?? null)
                        : null,
                reason: values.reason ? values.reason : null,
            });
            form.reset({
                ...GRANT_FORM_DEFAULT_VALUES,
                accessLevel: values.accessLevel,
            });
            addToast({
                variant: 'success',
                title: 'Autorização de agenda concedida',
                description: 'O acesso à agenda do profissional foi registrado na auditoria.',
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
            await revokeGrantMutation.mutateAsync(grantToRevoke.id);
            addToast({
                variant: 'info',
                title: 'Autorização revogada',
                description: 'O acesso à agenda do profissional foi removido imediatamente.',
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
                open
                onClose={() => {
                    if (!isBusy) onClose();
                }}
                dismissible={!isBusy}
                title="Autorizações de agenda"
                description="Conceda ou revogue acesso de visualização (somente leitura) ou gestão (criar, editar, alterar situação e excluir) para agendas de profissionais específicos."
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
                                Nova autorização por profissional
                            </h3>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-300">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                    {accessLevel === 'manage'
                                        ? 'Permite criar, editar, mudar situação e excluir'
                                        : 'Apenas visualização da agenda'}
                                </span>
                            </span>
                        </div>

                        <div>
                            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                Nível de acesso na agenda alvo
                            </span>
                            <div
                                role="group"
                                aria-label="Nível de acesso da autorização"
                                className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
                            >
                                {(
                                    [
                                        ['read', 'Somente leitura'],
                                        ['manage', 'Gerenciar agenda'],
                                    ] as const satisfies readonly [
                                        AppointmentGrantAccessLevel,
                                        string,
                                    ][]
                                ).map(([val, label]) => (
                                    <button
                                        key={val}
                                        type="button"
                                        aria-pressed={accessLevel === val}
                                        onClick={() =>
                                            form.setValue('accessLevel', val, {
                                                shouldDirty: true,
                                            })
                                        }
                                        className={cn(
                                            'min-h-8.5 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                            accessLevel === val
                                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {!canReadUsers ? (
                            <div
                                role="alert"
                                className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                            >
                                Seu perfil não possui permissão para listar usuários ativos (
                                <code className="font-mono">users:show</code>). Solicite ao
                                administrador para selecionar beneficiários ou profissionais.
                            </div>
                        ) : null}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-2">
                                {canReadUsers && (
                                    <SearchInput
                                        surface="subtle"
                                        value={granteeSearch}
                                        maxLength={100}
                                        onChange={(e) => setGranteeSearch(e.target.value)}
                                        placeholder="Filtrar beneficiário por nome ou e-mail..."
                                        aria-label="Filtrar usuário beneficiário"
                                    />
                                )}
                                {canReadUsers && granteeUsersError && (
                                    <div
                                        role="alert"
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                    >
                                        <span>{getApiErrorMessage(granteeUsersErrorObj)}</span>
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
                                <Select
                                    label="Beneficiário (quem receberá acesso)"
                                    requiredMark
                                    disabled={!canReadUsers || loadingGranteeUsers}
                                    error={form.formState.errors.granteeUserId?.message}
                                    {...form.register('granteeUserId')}
                                >
                                    <option value="">
                                        {!canReadUsers
                                            ? 'Lista de usuários indisponível'
                                            : loadingGranteeUsers
                                              ? 'Carregando usuários...'
                                              : 'Selecione o usuário...'}
                                    </option>
                                    {granteeUsersList.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.firstName} ${u.lastName}`.trim()} ({u.email})
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div className="space-y-2">
                                {canReadUsers && (
                                    <SearchInput
                                        surface="subtle"
                                        value={targetSearch}
                                        maxLength={100}
                                        onChange={(e) => setTargetSearch(e.target.value)}
                                        placeholder="Filtrar profissional alvo por nome ou e-mail..."
                                        aria-label="Filtrar profissional alvo"
                                    />
                                )}
                                {canReadUsers && targetUsersError && (
                                    <div
                                        role="alert"
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                    >
                                        <span>{getApiErrorMessage(targetUsersErrorObj)}</span>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => void refetchTargetUsers()}
                                        >
                                            Tentar novamente
                                        </Button>
                                    </div>
                                )}
                                <Select
                                    label="Agenda do profissional alvo"
                                    requiredMark
                                    disabled={!canReadUsers || loadingTargetUsers}
                                    error={form.formState.errors.targetProfessionalId?.message}
                                    {...form.register('targetProfessionalId')}
                                >
                                    <option value="">
                                        {!canReadUsers
                                            ? 'Lista de profissionais indisponível'
                                            : loadingTargetUsers
                                              ? 'Carregando profissionais...'
                                              : 'Selecione o profissional...'}
                                    </option>
                                    {targetUsersList.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.firstName} ${u.lastName}`.trim()} ({u.email})
                                        </option>
                                    ))}
                                </Select>
                            </div>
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
                                placeholder="Ex.: Secretária do consultório, cobertura de plantão..."
                                maxLength={300}
                                error={form.formState.errors.reason?.message}
                                {...form.register('reason')}
                            />
                        </div>

                        <div className="flex justify-end pt-1">
                            <Button
                                type="submit"
                                size="sm"
                                disabled={!canReadUsers}
                                loading={createGrantMutation.isPending}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Conceder acesso
                            </Button>
                        </div>
                    </form>

                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                {includeExpired
                                    ? 'Autorizações registradas'
                                    : 'Autorizações ativas'}{' '}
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
                            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhuma autorização de agenda encontrada.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                                {grants.map((grant) => {
                                    const isExpired = Boolean(
                                        grant.expiresAt &&
                                        new Date(grant.expiresAt).getTime() <= referenceNowMs,
                                    );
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
                                                    <span
                                                        className="text-slate-400"
                                                        aria-hidden="true"
                                                    >
                                                        →
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                        <span>
                                                            Agenda: {grant.targetProfessional.name}
                                                        </span>
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                                            grant.accessLevel === 'manage'
                                                                ? 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-700/60 dark:bg-brand-500/20 dark:text-brand-200'
                                                                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                                                        )}
                                                    >
                                                        {grant.accessLevel === 'manage'
                                                            ? 'Gerenciar'
                                                            : 'Somente leitura'}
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
                            onClick={onClose}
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
                title="Revogar autorização de agenda?"
                description="O usuário perderá imediatamente o acesso concedido à agenda deste profissional."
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
                        à agenda de{' '}
                        <strong className="font-semibold text-slate-900 dark:text-white">
                            {grantToRevoke.targetProfessional.name}
                        </strong>
                        ?
                    </p>
                )}
            </ConfirmDialog>
        </>
    );
}

export function AppointmentGrantsModal({ open, onClose }: AppointmentGrantsModalProps) {
    if (!open) return null;
    return <AppointmentGrantsModalContent onClose={onClose} />;
}
