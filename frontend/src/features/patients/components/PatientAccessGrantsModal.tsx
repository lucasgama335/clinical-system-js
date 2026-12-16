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
import { formatDateTime } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import { Clock, HeartPulse, Loader2, Plus, Trash2, User } from 'lucide-react';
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

    const [includeExpired, setIncludeExpired] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const [patientSearch, setPatientSearch] = useState('');
    const debouncedUserSearch = useDebounce(userSearch.trim(), 300);
    const debouncedPatientSearch = useDebounce(patientSearch.trim(), 300);
    const [nowMs] = useState(() => Date.now());
    const [grantToRevoke, setGrantToRevoke] = useState<ApiPatientAccessGrant | null>(null);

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
        canReadUsers,
    );
    const usersList = usersData?.users ?? [];

    const {
        data: patientsData,
        isLoading: loadingPatients,
        isError: patientsError,
        error: patientsErrorObj,
        refetch: refetchPatients,
    } = usePatientsList(
        {
            page: 1,
            limit: 50,
            ...(debouncedPatientSearch ? { search: debouncedPatientSearch } : {}),
        },
        !fixedPatient && canReadPatients,
    );
    const patientsList = patientsData?.patients ?? [];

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
                description="Conceda acesso pontual ao prontuário de um paciente específico para usuários que ainda não possuem agendamento ou evolução vinculada."
                size="lg"
            >
                <div className="space-y-6">
                    <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        noValidate
                        className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                            Nova autorização por paciente
                        </h3>

                        {!canReadUsers && (
                            <div
                                role="alert"
                                className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                            >
                                Seu perfil não possui permissão para listar usuários ativos (
                                <code className="font-mono">users:show</code>).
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
                                {canReadUsers && (
                                    <SearchInput
                                        surface="subtle"
                                        value={userSearch}
                                        maxLength={100}
                                        onChange={(e) => setUserSearch(e.target.value)}
                                        placeholder="Filtrar usuário beneficiário..."
                                        aria-label="Filtrar usuário beneficiário"
                                    />
                                )}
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
                                <Select
                                    label="Beneficiário (quem receberá acesso)"
                                    requiredMark
                                    disabled={!canReadUsers || loadingUsers}
                                    error={form.formState.errors.granteeUserId?.message}
                                    {...form.register('granteeUserId')}
                                >
                                    <option value="">
                                        {!canReadUsers
                                            ? 'Lista de usuários indisponível'
                                            : loadingUsers
                                              ? 'Carregando usuários...'
                                              : 'Selecione o usuário...'}
                                    </option>
                                    {usersList.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {`${u.firstName} ${u.lastName}`.trim()} ({u.email})
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            {fixedPatient ? (
                                <input type="hidden" {...form.register('patientId')} />
                            ) : (
                                <div className="space-y-2">
                                    {canReadPatients && (
                                        <SearchInput
                                            surface="subtle"
                                            value={patientSearch}
                                            maxLength={100}
                                            onChange={(e) => setPatientSearch(e.target.value)}
                                            placeholder="Filtrar paciente por nome, CPF completo ou telefone..."
                                            aria-label="Filtrar paciente"
                                        />
                                    )}
                                    {canReadPatients && patientsError && (
                                        <div
                                            role="alert"
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                        >
                                            <span>{getApiErrorMessage(patientsErrorObj)}</span>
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
                                    <Select
                                        label="Paciente alvo"
                                        requiredMark
                                        disabled={!canReadPatients || loadingPatients}
                                        error={form.formState.errors.patientId?.message}
                                        {...form.register('patientId')}
                                    >
                                        <option value="">
                                            {!canReadPatients
                                                ? 'Lista de pacientes indisponível'
                                                : loadingPatients
                                                  ? 'Carregando pacientes...'
                                                  : 'Selecione o paciente...'}
                                        </option>
                                        {patientsList.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {getPatientDisplayName(p)}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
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
                                placeholder="Ex.: Cobertura de atendimento, segunda opinião clínica..."
                                maxLength={300}
                                error={form.formState.errors.reason?.message}
                                {...form.register('reason')}
                            />
                        </div>

                        <div className="flex justify-end pt-1">
                            <Button
                                type="submit"
                                size="sm"
                                disabled={!canReadUsers || !canReadPatients}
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
                                Nenhuma autorização de acesso ao prontuário encontrada.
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
                                                        <HeartPulse
                                                            className="h-3 w-3 text-brand-700 dark:text-brand-300 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{grant.patient.name}</span>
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
