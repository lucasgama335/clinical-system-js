import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    Clock,
    Loader2,
    Megaphone,
    Plus,
    ShieldAlert,
} from 'lucide-react';
import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import {
    useCreateNotice,
    useNoticeAudienceOptions,
    useNoticeDetail,
    useUpdateNotice,
} from '../api/noticesQueries';
import {
    NoticeAudienceOptionsError,
    NoticeAudienceSelector,
} from '../components/NoticeAudienceSelector';
import { noticeFormSchema, type NoticeFormValues } from '../schemas/noticeSchemas';
import type {
    ApiNotice,
    CreateNoticePayload,
    NoticeAudienceDepartment,
    NoticeAudienceOptions,
    NoticeAudienceType,
} from '../types';
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '../utils/notices';

interface NoticeFormContentProps {
    noticeId?: string;
    notice?: ApiNotice;
    options?: NoticeAudienceOptions;
    optionsLoading: boolean;
    optionsError: unknown;
    onRetryOptions: () => void;
}

function NoticeFormContent({
    noticeId,
    notice,
    options,
    optionsLoading,
    optionsError,
    onRetryOptions,
}: NoticeFormContentProps) {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(noticeId);

    const createMutation = useCreateNotice();
    const updateMutation = useUpdateNotice();

    const departments = useMemo<NoticeAudienceDepartment[]>(() => {
        const map = new Map<string, NoticeAudienceDepartment>();
        for (const department of notice?.audience.departments ?? []) {
            map.set(department.id, department);
        }
        for (const department of options?.departments ?? []) {
            map.set(department.id, department);
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [notice?.audience.departments, options?.departments]);

    const users = useMemo(() => {
        const map = new Map<string, NoticeAudienceOptions['users'][number]>();
        for (const user of notice?.audience.users ?? []) {
            map.set(user.id, user);
        }
        for (const user of options?.users ?? []) {
            map.set(user.id, user);
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [notice?.audience.users, options?.users]);

    const form = useForm<NoticeFormValues>({
        resolver: zodResolver(noticeFormSchema),
        defaultValues: {
            title: notice?.title ?? '',
            message: notice?.message ?? '',
            audienceType: notice?.audienceType ?? 'all',
            departmentIds: (notice?.audience.departments ?? []).map((department) => department.id),
            userIds: (notice?.audience.users ?? []).map((user) => user.id),
            isBlocking: notice?.isBlocking ?? false,
            isActive: notice?.isActive ?? true,
            expiresAt: toDateTimeLocalValue(notice?.expiresAt ?? null),
        },
    });

    const watchedAudienceType = useWatch({ control: form.control, name: 'audienceType' });
    const watchedDepartmentIds = useWatch({ control: form.control, name: 'departmentIds' });
    const watchedUserIds = useWatch({ control: form.control, name: 'userIds' });
    const watchedIsBlocking = useWatch({ control: form.control, name: 'isBlocking' }) ?? false;
    const watchedIsActive = useWatch({ control: form.control, name: 'isActive' }) ?? true;

    const handleAudienceTypeChange = (type: NoticeAudienceType) => {
        form.setValue('audienceType', type, { shouldDirty: true, shouldValidate: true });
        form.clearErrors(['departmentIds', 'userIds']);
    };

    const handleToggleDepartment = (id: string) => {
        const current = new Set(form.getValues('departmentIds'));
        if (current.has(id)) {
            current.delete(id);
        } else {
            current.add(id);
        }
        form.setValue('departmentIds', Array.from(current), {
            shouldDirty: true,
            shouldValidate: true,
        });
        if (current.size > 0) {
            form.clearErrors('departmentIds');
        }
    };

    const handleToggleUser = (id: string) => {
        const current = new Set(form.getValues('userIds'));
        if (current.has(id)) {
            current.delete(id);
        } else {
            current.add(id);
        }
        form.setValue('userIds', Array.from(current), {
            shouldDirty: true,
            shouldValidate: true,
        });
        if (current.size > 0) {
            form.clearErrors('userIds');
        }
    };

    const onSubmit = async (values: NoticeFormValues) => {
        const expiresAt = fromDateTimeLocalValue(values.expiresAt);
        if (values.expiresAt && !expiresAt) {
            form.setError('expiresAt', {
                message: 'Informe uma data e hora de expiração válidas.',
            });
            return;
        }

        const payload: CreateNoticePayload = {
            title: values.title.trim(),
            message: values.message.trim(),
            audienceType: values.audienceType,
            ...(values.audienceType === 'departments'
                ? { departmentIds: values.departmentIds }
                : {}),
            ...(values.audienceType === 'users' ? { userIds: values.userIds } : {}),
            isBlocking: values.isBlocking,
            isActive: values.isActive,
            expiresAt,
        };

        try {
            if (isEditing && noticeId) {
                await updateMutation.mutateAsync({ id: noticeId, payload });
                addToast({
                    variant: 'success',
                    title: 'Aviso atualizado',
                    description: `${payload.title} foi salvo com sucesso.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Aviso criado',
                    description: `${payload.title} já está disponível para o público selecionado.`,
                });
            }
            navigate(APP_ROUTES.notices);
        } catch (error) {
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar o aviso'
                    : 'Não foi possível criar o aviso',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const audienceErrorMessage =
        watchedAudienceType === 'departments'
            ? form.formState.errors.departmentIds?.message
            : watchedAudienceType === 'users'
              ? form.formState.errors.userIds?.message
              : undefined;

    return (
        <div className="space-y-6">
            <section className="space-y-3">
                <Link
                    to={APP_ROUTES.notices}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Avisos</span>
                </Link>
                <div>
                    <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                        {isEditing ? 'Editar aviso' : 'Novo aviso'}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {isEditing
                            ? 'Atualize o conteúdo, o público ou as configurações de exibição do aviso.'
                            : 'Cadastre uma mensagem para ser exibida aos usuários do sistema.'}
                    </p>
                </div>
            </section>

            <form
                onSubmit={form.handleSubmit(onSubmit)}
                noValidate
                className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="space-y-6 p-5 sm:p-6">
                    <section className="space-y-4">
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                <Megaphone className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div>
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Conteúdo
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Título e mensagem exibidos aos destinatários.
                                </p>
                            </div>
                        </div>

                        <Input
                            label="Título do aviso"
                            placeholder="Ex.: Manutenção programada no sistema"
                            requiredMark
                            maxLength={150}
                            helperText="Máximo de 150 caracteres."
                            error={form.formState.errors.title?.message}
                            {...form.register('title')}
                        />

                        <Textarea
                            label="Mensagem"
                            placeholder="Escreva o conteúdo do aviso..."
                            requiredMark
                            rows={6}
                            maxLength={5000}
                            helperText="Máximo de 5000 caracteres. Quebras de linha são preservadas."
                            error={form.formState.errors.message?.message}
                            {...form.register('message')}
                        />
                    </section>

                    <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                        <section className="space-y-3">
                            <div className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                        Público
                                    </h2>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Escolha quem deverá visualizar este aviso.
                                    </p>
                                </div>
                            </div>

                            {Boolean(optionsError) && (
                                <NoticeAudienceOptionsError
                                    message={getApiErrorMessage(
                                        optionsError,
                                        'Não foi possível carregar departamentos e usuários.',
                                    )}
                                    onRetry={onRetryOptions}
                                />
                            )}

                            <NoticeAudienceSelector
                                audienceType={watchedAudienceType}
                                departmentIds={watchedDepartmentIds}
                                userIds={watchedUserIds}
                                departments={departments}
                                users={users}
                                loading={optionsLoading}
                                errorMessage={audienceErrorMessage}
                                onAudienceTypeChange={handleAudienceTypeChange}
                                onToggleDepartment={handleToggleDepartment}
                                onToggleUser={handleToggleUser}
                            />
                        </section>
                    </div>

                    <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                        <section className="space-y-4">
                            <div className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                    <Clock className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                        Exibição
                                    </h2>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Controle quando o aviso fica ativo e por quanto tempo.
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                                <div>
                                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                        Aviso ativo
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Quando desativado, o aviso deixa de aparecer e de bloquear o
                                        sistema, mas permanece cadastrado.
                                    </p>
                                </div>
                                <Switch
                                    checked={watchedIsActive}
                                    onChange={(checked) =>
                                        form.setValue('isActive', checked, {
                                            shouldDirty: true,
                                            shouldValidate: true,
                                        })
                                    }
                                    ariaLabel="Aviso ativo"
                                />
                            </div>

                            <div
                                className={cn(
                                    'rounded-xl border transition-colors',
                                    watchedIsBlocking
                                        ? 'border-red-200 bg-red-50/50 dark:border-red-500/30 dark:bg-red-950/20'
                                        : 'border-slate-200 dark:border-slate-800',
                                )}
                            >
                                <div className="flex items-start justify-between gap-4 px-4 py-3">
                                    <div>
                                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                            Aviso bloqueante
                                        </p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            Enquanto não for confirmado pelo usuário, ele ficará
                                            impedido de acessar qualquer parte do sistema.
                                        </p>
                                    </div>
                                    <Switch
                                        checked={watchedIsBlocking}
                                        onChange={(checked) =>
                                            form.setValue('isBlocking', checked, {
                                                shouldDirty: true,
                                                shouldValidate: true,
                                            })
                                        }
                                        ariaLabel="Aviso bloqueante"
                                    />
                                </div>
                                {watchedIsBlocking && (
                                    <div className="mx-4 mb-3 flex items-start gap-2 rounded-lg bg-red-100/80 px-3 py-2.5 text-xs text-red-800 dark:bg-red-950/50 dark:text-red-200">
                                        <AlertTriangle
                                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <p>
                                            O usuário verá este aviso em tela cheia e só voltará a
                                            navegar após clicar em “Estou ciente”. A edição do
                                            conteúdo, do público ou do bloqueio faz o aviso ser
                                            exibido novamente para todos.
                                        </p>
                                    </div>
                                )}
                            </div>

                            <Input
                                type="datetime-local"
                                label="Expira em (opcional)"
                                helperText="Após essa data e hora o aviso deixa de ser exibido e de bloquear o sistema. Deixe em branco para não expirar."
                                error={form.formState.errors.expiresAt?.message}
                                {...form.register('expiresAt')}
                            />
                        </section>
                    </div>
                </div>

                <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/80 sm:flex-row sm:justify-end sm:px-6">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={isSubmitting}
                        onClick={() => navigate(APP_ROUTES.notices)}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="submit"
                        loading={isSubmitting}
                        leftIcon={
                            isEditing ? (
                                <Check className="h-4 w-4" aria-hidden="true" />
                            ) : (
                                <Plus className="h-4 w-4" aria-hidden="true" />
                            )
                        }
                    >
                        {isEditing ? 'Salvar alterações' : 'Criar aviso'}
                    </Button>
                </div>
            </form>
        </div>
    );
}

export function NoticeFormPage() {
    const { noticeId } = useParams<{ noticeId?: string }>();
    const isEditing = Boolean(noticeId);

    const { isLoading: loadingMyPermissions, can } = useMyPermissions();
    const canAccessForm = can(PERMISSIONS.NOTICES_SHOW) && can(PERMISSIONS.NOTICES_MANAGE);

    const {
        data: noticeDetail,
        isLoading: loadingDetail,
        isError: detailError,
        error: detailErrorObject,
    } = useNoticeDetail(noticeId, isEditing && !loadingMyPermissions && canAccessForm);

    const {
        data: options,
        isLoading: loadingOptions,
        isError: optionsErrorFlag,
        error: optionsErrorObject,
        refetch: refetchOptions,
    } = useNoticeAudienceOptions(!loadingMyPermissions && canAccessForm);

    if (loadingMyPermissions || (isEditing && loadingDetail)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>
                    {isEditing ? 'Carregando dados do aviso...' : 'Verificando permissões...'}
                </span>
            </div>
        );
    }

    if (!canAccessForm) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você precisa das permissões notices:show e notices:manage para editar avisos.'
                        : 'Você precisa das permissões notices:show e notices:manage para criar novos avisos.'
                }
                action={
                    <Link to={APP_ROUTES.notices}>
                        <Button variant="secondary" size="sm">
                            Voltar para Avisos
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !noticeDetail)) {
        return (
            <EmptyState
                icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
                title="Aviso não encontrado"
                description={getApiErrorMessage(
                    detailErrorObject,
                    'O aviso solicitado não está disponível ou foi removido.',
                )}
                action={
                    <Link to={APP_ROUTES.notices}>
                        <Button variant="secondary" size="sm">
                            Voltar para Avisos
                        </Button>
                    </Link>
                }
            />
        );
    }

    return (
        <NoticeFormContent
            key={noticeId ?? 'new'}
            noticeId={noticeId}
            notice={noticeDetail}
            options={options}
            optionsLoading={loadingOptions}
            optionsError={optionsErrorFlag ? optionsErrorObject : null}
            onRetryOptions={() => void refetchOptions()}
        />
    );
}
