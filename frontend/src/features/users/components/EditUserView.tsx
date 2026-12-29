import { UserConsentsCard } from '@/features/consents/components/UserConsentsCard';
import { AvatarUploadControl } from '@/features/uploads/components/AvatarUploadControl';
import { ProfessionalCouncilDocumentUploadControl } from '@/features/uploads/components/ProfessionalCouncilDocumentUploadControl';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import {
    BRAZILIAN_UFS,
    formatProfessionalCouncilLabel,
    HEALTH_COUNCILS,
} from '@/shared/constants/healthCouncils';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { getTodayIsoDate } from '@/shared/utils/date';
import { formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Check, FileCheck2, ShieldCheck, Stethoscope, User } from 'lucide-react';
import { useMemo, useState, type FocusEvent } from 'react';
import { Controller, useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import {
    useRemoveUserAvatar,
    useRemoveUserProfessionalCouncilDocument,
    useUpdateUser,
    useUpdateUserAvatar,
    useUpdateUserProfessionalCouncilDocument,
} from '../api/usersQueries';
import { updateUserSchema, type UpdateUserFormValues } from '../schemas/userSchemas';
import type { ApiUser } from '../types';
import { UserAccessPanel } from './access/UserAccessPanel';
import { UserSummaryAside } from './UserSummaryAside';

interface EditUserViewProps {
    userDetail: ApiUser;
    isEditingSelf: boolean;
    canEditTargetProfile: boolean;
    canChangeUserEmail: boolean;
    canViewAccess: boolean;
}

type EditUserTab = 'profile' | 'professional' | 'access' | 'consents';

function EditProfessionalPreview({ control }: { control: Control<UpdateUserFormValues> }) {
    const [
        firstName = '',
        lastName = '',
        councilType = '',
        councilState = '',
        councilNumber = '',
        rqe = '',
    ] = useWatch({
        control,
        name: [
            'firstName',
            'lastName',
            'professionalCouncilType',
            'professionalCouncilState',
            'professionalCouncilNumber',
            'professionalRqe',
        ],
    });

    const displayName = `${firstName} ${lastName}`.trim() || 'Profissional';
    const previewStamp = formatProfessionalCouncilLabel({
        professionalCouncilType: councilType,
        professionalCouncilState: councilState,
        professionalCouncilNumber: councilNumber,
        professionalRqe: rqe,
    });

    return (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pré-visualização nos documentos e PDFs</span>
            </div>
            <div className="mt-2.5 text-sm">
                <p className="font-semibold text-slate-900 dark:text-white">{displayName}</p>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {previewStamp ?? 'Nenhum registro profissional configurado'}
                </p>
            </div>
        </div>
    );
}

function EditUserSummary({
    control,
    userDetail,
    isEditingSelf,
    canEditTargetProfile,
}: {
    control: Control<UpdateUserFormValues>;
    userDetail: ApiUser;
    isEditingSelf: boolean;
    canEditTargetProfile: boolean;
}) {
    const updateAvatarMutation = useUpdateUserAvatar();
    const removeAvatarMutation = useRemoveUserAvatar();
    const [firstName = '', lastName = '', email = '', phone = ''] = useWatch({
        control,
        name: ['firstName', 'lastName', 'email', 'phone'],
    });
    const previewName =
        `${capitalizeName(firstName)} ${capitalizeName(lastName)}`.trim() || 'Usuário';

    const avatarSlot = canEditTargetProfile ? (
        <AvatarUploadControl
            name={previewName}
            avatarUrl={userDetail.avatarUrl}
            purpose="user_avatar"
            size="lg"
            variant="compact"
            onUploadComplete={async (uploadId) => {
                const updated = await updateAvatarMutation.mutateAsync({
                    id: userDetail.id,
                    uploadId,
                    isSelf: isEditingSelf,
                });
                return updated.avatarUrl;
            }}
            onRemoveAvatar={async () => {
                await removeAvatarMutation.mutateAsync({
                    id: userDetail.id,
                    isSelf: isEditingSelf,
                });
            }}
        >
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {previewName}
            </p>
            {userDetail.isSuperUser && (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-300">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Super Administrador
                </span>
            )}
        </AvatarUploadControl>
    ) : undefined;

    return (
        <UserSummaryAside
            firstName={firstName}
            lastName={lastName}
            email={email}
            phone={phone}
            fallbackName="Usuário"
            userDetail={userDetail}
            avatarSlot={avatarSlot}
        />
    );
}

function EmailChangeWarning({
    control,
    originalEmail,
    canEditEmail,
}: {
    control: Control<UpdateUserFormValues>;
    originalEmail: string;
    canEditEmail: boolean;
}) {
    const watchedEmail = useWatch({ control, name: 'email' }) ?? '';
    const isDirtyEmail =
        canEditEmail && watchedEmail.trim().toLowerCase() !== originalEmail.toLowerCase();

    if (!isDirtyEmail) return null;

    return (
        <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
                Alterar o e-mail revoga imediatamente todas as sessões ativas deste usuário e exige
                nova confirmação no endereço informado.
            </span>
        </div>
    );
}

export function EditUserView({
    userDetail,
    isEditingSelf,
    canEditTargetProfile,
    canChangeUserEmail,
    canViewAccess,
}: EditUserViewProps) {
    const addToast = useAppStore((s) => s.addToast);
    const updateMutation = useUpdateUser();
    const updateDocumentMutation = useUpdateUserProfessionalCouncilDocument();
    const removeDocumentMutation = useRemoveUserProfessionalCouncilDocument();
    const [activeTab, setActiveTab] = useState<EditUserTab>('profile');

    const canEditEmail = canEditTargetProfile && canChangeUserEmail && !isEditingSelf;
    const consentsSectionNumber = !canViewAccess ? '02' : userDetail.isSuperUser ? '03' : '04';

    const serverValues = useMemo<UpdateUserFormValues>(
        () => ({
            firstName: userDetail.firstName,
            lastName: userDetail.lastName,
            email: userDetail.email,
            phone: userDetail.phone ? formatPhoneMask(userDetail.phone) : '',
            birthDate: userDetail.birthDate ?? '',
            professionalCouncilType: userDetail.professionalCouncilType ?? '',
            professionalCouncilState: userDetail.professionalCouncilState ?? '',
            professionalCouncilNumber: userDetail.professionalCouncilNumber ?? '',
            professionalRqe: userDetail.professionalRqe ?? '',
        }),
        [
            userDetail.firstName,
            userDetail.lastName,
            userDetail.email,
            userDetail.phone,
            userDetail.birthDate,
            userDetail.professionalCouncilType,
            userDetail.professionalCouncilState,
            userDetail.professionalCouncilNumber,
            userDetail.professionalRqe,
        ],
    );

    const form = useForm<UpdateUserFormValues>({
        resolver: zodResolver(updateUserSchema),
        values: serverValues,
        // Preserva edições em andamento caso uma revalidação em segundo plano atualize o cache
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });

    const { onBlur: handleFirstNameBlur, ...firstNameField } = form.register('firstName');
    const { onBlur: handleLastNameBlur, ...lastNameField } = form.register('lastName');

    const handleCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeName(event.target.value);
            if (formatted !== event.target.value) {
                form.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        form.formState.isSubmitted || Boolean(form.formState.errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const [councilType = '', councilState = '', councilNumber = '', rqe = ''] = useWatch({
        control: form.control,
        name: [
            'professionalCouncilType',
            'professionalCouncilState',
            'professionalCouncilNumber',
            'professionalRqe',
        ],
    });
    const hasAnyProfessionalValue = Boolean(councilType || councilState || councilNumber || rqe);

    const handleInvalidSubmit = (formErrors: FieldErrors<UpdateUserFormValues>) => {
        if (
            formErrors.firstName ||
            formErrors.lastName ||
            formErrors.email ||
            formErrors.phone ||
            formErrors.birthDate
        ) {
            setActiveTab('profile');
            return;
        }
        if (
            formErrors.professionalCouncilType ||
            formErrors.professionalCouncilState ||
            formErrors.professionalCouncilNumber ||
            formErrors.professionalRqe
        ) {
            setActiveTab('professional');
        }
    };

    const onSubmit = async (values: UpdateUserFormValues) => {
        const normalizedEmail = values.email.trim().toLowerCase();
        const emailChanged = canEditEmail && normalizedEmail !== userDetail.email.toLowerCase();

        try {
            const updatedUser = await updateMutation.mutateAsync({
                id: userDetail.id,
                payload: {
                    firstName: values.firstName,
                    lastName: values.lastName,
                    ...(emailChanged ? { email: normalizedEmail } : {}),
                    phone: values.phone.trim() ? values.phone.trim() : null,
                    birthDate: values.birthDate.trim() || null,
                    professionalCouncilType: values.professionalCouncilType.trim() || null,
                    professionalCouncilState: values.professionalCouncilState.trim()
                        ? values.professionalCouncilState.trim().toUpperCase()
                        : null,
                    professionalCouncilNumber: values.professionalCouncilNumber.trim() || null,
                    professionalRqe: values.professionalRqe.trim() || null,
                },
            });

            form.reset(
                {
                    firstName: updatedUser.firstName,
                    lastName: updatedUser.lastName,
                    email: updatedUser.email,
                    phone: updatedUser.phone ? formatPhoneMask(updatedUser.phone) : '',
                    birthDate: updatedUser.birthDate ?? '',
                    professionalCouncilType: updatedUser.professionalCouncilType ?? '',
                    professionalCouncilState: updatedUser.professionalCouncilState ?? '',
                    professionalCouncilNumber: updatedUser.professionalCouncilNumber ?? '',
                    professionalRqe: updatedUser.professionalRqe ?? '',
                },
                { keepDirtyValues: false, keepErrors: false },
            );

            addToast({
                variant: 'success',
                title: 'Usuário atualizado',
                description: emailChanged
                    ? 'Dados salvos. Como o e-mail foi alterado, as sessões do usuário foram encerradas e uma nova confirmação será exigida.'
                    : 'Dados do usuário atualizados com sucesso.',
            });
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (isApiErrorStatus(err, 409)) {
                setActiveTab('profile');
                form.setError('email', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o usuário',
                description: message,
            });
        }
    };

    const emailHelperText = isEditingSelf
        ? 'Por segurança, você não pode alterar seu próprio e-mail por esta tela.'
        : !canChangeUserEmail
          ? 'Permissão users:change-email necessária para alterar o e-mail desta conta.'
          : undefined;

    const { dirtyFields } = form.formState;
    const isProfileDirty = Boolean(
        dirtyFields.firstName ||
        dirtyFields.lastName ||
        dirtyFields.email ||
        dirtyFields.phone ||
        dirtyFields.birthDate,
    );
    const isProfessionalDirty = Boolean(
        dirtyFields.professionalCouncilType ||
        dirtyFields.professionalCouncilState ||
        dirtyFields.professionalCouncilNumber ||
        dirtyFields.professionalRqe,
    );
    const hasProfileErrors = Boolean(
        form.formState.errors.firstName ||
        form.formState.errors.lastName ||
        form.formState.errors.email ||
        form.formState.errors.phone ||
        form.formState.errors.birthDate,
    );
    const hasProfessionalErrors = Boolean(
        form.formState.errors.professionalCouncilType ||
        form.formState.errors.professionalCouncilState ||
        form.formState.errors.professionalCouncilNumber ||
        form.formState.errors.professionalRqe,
    );
    const isFormTabActive = activeTab === 'profile' || activeTab === 'professional';

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-8 space-y-4">
                <nav
                    role="tablist"
                    aria-label="Seções do usuário"
                    className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'profile'}
                        onClick={() => setActiveTab('profile')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'profile'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dados cadastrais</span>
                        {isProfileDirty && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium leading-none text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Alterado
                            </span>
                        )}
                        {hasProfileErrors && (
                            <span
                                aria-label="Contém campos inválidos"
                                className="h-2 w-2 rounded-full bg-red-500"
                            />
                        )}
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'professional'}
                        onClick={() => setActiveTab('professional')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'professional'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dados profissionais</span>
                        {isProfessionalDirty && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium leading-none text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Alterado
                            </span>
                        )}
                        {hasProfessionalErrors && (
                            <span
                                aria-label="Contém campos inválidos"
                                className="h-2 w-2 rounded-full bg-red-500"
                            />
                        )}
                    </button>

                    {canViewAccess && (
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'access'}
                            onClick={() => setActiveTab('access')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'access'
                                    ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Acessos e Permissões</span>
                        </button>
                    )}

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'consents'}
                        onClick={() => setActiveTab('consents')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'consents'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Consentimentos LGPD</span>
                    </button>
                </nav>

                {/* Abas 1 e 2: Dados cadastrais e Dados profissionais */}
                <form
                    onSubmit={form.handleSubmit(onSubmit, handleInvalidSubmit)}
                    noValidate
                    className={cn(
                        'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden',
                        !isFormTabActive && 'hidden',
                    )}
                >
                    <div
                        role="tabpanel"
                        className={cn('p-5 sm:p-6 space-y-5', activeTab !== 'profile' && 'hidden')}
                    >
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Dados cadastrais
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {canEditTargetProfile
                                    ? 'Atualize as informações principais da conta.'
                                    : 'Visualização somente leitura dos dados cadastrais.'}
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Primeiro nome"
                                requiredMark
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.firstName?.message}
                                {...firstNameField}
                                onBlur={handleCapitalizeOnBlur('firstName', handleFirstNameBlur)}
                            />
                            <Input
                                label="Último nome"
                                requiredMark
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.lastName?.message}
                                {...lastNameField}
                                onBlur={handleCapitalizeOnBlur('lastName', handleLastNameBlur)}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="E-mail"
                                type="email"
                                requiredMark
                                disabled={!canEditEmail}
                                helperText={emailHelperText}
                                error={form.formState.errors.email?.message}
                                {...form.register('email')}
                            />
                            <Controller
                                control={form.control}
                                name="phone"
                                render={({ field, fieldState }) => (
                                    <Input
                                        ref={field.ref}
                                        name={field.name}
                                        label="Telefone"
                                        type="tel"
                                        inputMode="tel"
                                        maxLength={15}
                                        autoComplete="tel"
                                        placeholder="(79) 99568-8563"
                                        disabled={!canEditTargetProfile}
                                        error={fieldState.error?.message}
                                        value={field.value}
                                        onChange={(e) =>
                                            field.onChange(formatPhoneMask(e.target.value))
                                        }
                                        onBlur={field.onBlur}
                                    />
                                )}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Data de nascimento"
                                type="date"
                                max={getTodayIsoDate()}
                                autoComplete="bday"
                                disabled={!canEditTargetProfile}
                                helperText="Opcional. Usada para exibir aniversariantes na dashboard."
                                error={form.formState.errors.birthDate?.message}
                                {...form.register('birthDate')}
                            />
                        </div>

                        <EmailChangeWarning
                            control={form.control}
                            originalEmail={userDetail.email}
                            canEditEmail={canEditEmail}
                        />
                    </div>

                    <div
                        role="tabpanel"
                        className={cn(
                            'p-5 sm:p-6 space-y-5',
                            activeTab !== 'professional' && 'hidden',
                        )}
                    >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Registro em Conselho Profissional
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    {canEditTargetProfile
                                        ? 'Conselho de classe, estado de atuação e número de registro usados automaticamente em documentos e PDFs.'
                                        : 'Visualização somente leitura dos dados profissionais.'}
                                </p>
                            </div>
                            {canEditTargetProfile && hasAnyProfessionalValue && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={updateMutation.isPending}
                                    onClick={() => {
                                        form.setValue('professionalCouncilType', '', {
                                            shouldDirty: true,
                                            shouldValidate: true,
                                        });
                                        form.setValue('professionalCouncilState', '', {
                                            shouldDirty: true,
                                            shouldValidate: true,
                                        });
                                        form.setValue('professionalCouncilNumber', '', {
                                            shouldDirty: true,
                                            shouldValidate: true,
                                        });
                                        form.setValue('professionalRqe', '', {
                                            shouldDirty: true,
                                            shouldValidate: true,
                                        });
                                    }}
                                >
                                    Limpar dados
                                </Button>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Select
                                id="edit-user-council-type"
                                label="Conselho profissional"
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.professionalCouncilType?.message}
                                {...form.register('professionalCouncilType')}
                            >
                                <option value="">Não informado</option>
                                {HEALTH_COUNCILS.map((council) => (
                                    <option key={council.code} value={council.code}>
                                        {council.code} — {council.name}
                                    </option>
                                ))}
                            </Select>

                            <Select
                                id="edit-user-council-state"
                                label="Estado de atuação (UF)"
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.professionalCouncilState?.message}
                                {...form.register('professionalCouncilState')}
                            >
                                <option value="">Selecione a UF</option>
                                {BRAZILIAN_UFS.map((uf) => (
                                    <option key={uf} value={uf}>
                                        {uf}
                                    </option>
                                ))}
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                id="edit-user-council-number"
                                label="Número de registro no conselho"
                                placeholder="Ex.: 123456"
                                helperText="Informe apenas o número de inscrição (sem sigla ou UF)."
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.professionalCouncilNumber?.message}
                                {...form.register('professionalCouncilNumber')}
                            />
                            <Input
                                id="edit-user-rqe"
                                label="Número de RQE"
                                placeholder="Ex.: 45678"
                                helperText="Opcional. Registro de Qualificação de Especialista."
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.professionalRqe?.message}
                                {...form.register('professionalRqe')}
                            />
                        </div>

                        <EditProfessionalPreview control={form.control} />

                        <ProfessionalCouncilDocumentUploadControl
                            documentUrl={userDetail.professionalCouncilDocumentUrl}
                            documentName={null}
                            canEdit={canEditTargetProfile}
                            disabled={updateMutation.isPending}
                            onUploadComplete={async (upload) => {
                                const updated = await updateDocumentMutation.mutateAsync({
                                    id: userDetail.id,
                                    uploadId: upload.id,
                                });
                                return updated.professionalCouncilDocumentUrl ?? null;
                            }}
                            onRemove={async () => {
                                await removeDocumentMutation.mutateAsync({ id: userDetail.id });
                            }}
                        />
                    </div>

                    {canEditTargetProfile && (
                        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {form.formState.isDirty
                                    ? 'Existem alterações não salvas.'
                                    : 'Dados sincronizados.'}
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={!form.formState.isDirty || updateMutation.isPending}
                                    onClick={() =>
                                        form.reset(serverValues, {
                                            keepDirtyValues: false,
                                            keepErrors: false,
                                        })
                                    }
                                >
                                    Restaurar
                                </Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={!form.formState.isDirty}
                                    loading={updateMutation.isPending}
                                    leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
                                >
                                    Salvar dados
                                </Button>
                            </div>
                        </div>
                    )}
                </form>

                {/* Aba 2: Acessos e Permissões */}
                {canViewAccess && (
                    <div role="tabpanel" className={cn(activeTab !== 'access' && 'hidden')}>
                        <UserAccessPanel key={userDetail.id} userId={userDetail.id} />
                    </div>
                )}

                {/* Aba 3: Consentimentos LGPD */}
                <div role="tabpanel" className={cn(activeTab !== 'consents' && 'hidden')}>
                    <UserConsentsCard
                        key={`consents-${userDetail.id}`}
                        userId={userDetail.id}
                        sectionNumber={consentsSectionNumber}
                    />
                </div>
            </div>

            <EditUserSummary
                control={form.control}
                userDetail={userDetail}
                isEditingSelf={isEditingSelf}
                canEditTargetProfile={canEditTargetProfile}
            />
        </div>
    );
}
