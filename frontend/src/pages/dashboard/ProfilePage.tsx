import {
    useActiveSessions,
    useChangePassword,
    useCurrentUser,
    useLogoutOtherDevices,
    useRevokeSession,
    useUpdateOwnProfile,
    type ApiSession,
} from '@/hooks/useAuthQueries';
import { getApiErrorMessage } from '@/lib/api';
import { capitalizeWords } from '@/utils/capitalizeWords';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    Calendar,
    Check,
    FileCheck2,
    Laptop,
    Loader2,
    LogOut,
    Monitor,
    Moon,
    RotateCcw,
    ShieldCheck,
    SlidersHorizontal,
    Sun,
    User,
} from 'lucide-react';
import { useState, type FocusEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ConsentsPrivacyPanel } from '../../components/profile/ConsentsPrivacyPanel';
import { TrustedDevicesCard } from '../../components/profile/TrustedDevicesCard';
import { TwoFactorSecurityCard } from '../../components/profile/TwoFactorSecurityCard';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import { Switch } from '../../components/ui/Switch';
import { cn } from '../../lib/cn';
import {
    changePasswordSchema,
    evaluatePasswordStrength,
    profileSchema,
    type ChangePasswordFormValues,
    type ProfileFormValues,
} from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';
import type { SidebarVariant, ThemeMode } from '../../types';
import {
    getActiveSeasonalThemeForDate,
    getSeasonalStatusMessage,
    SEASONAL_THEME_ORDER,
    SEASONAL_THEMES,
} from '../../utils/seasonal';
import {
    DEFAULT_PRIMARY_COLOR,
    getAccessibleForeground,
    normalizeHex,
    PRIMARY_COLOR_PRESETS,
} from '../../utils/themeColor';

type ProfileTab = 'personal' | 'security' | 'privacy' | 'preferences';

function formatSessionDevice(session: ApiSession): string {
    const parts = [session.os, session.browser, session.deviceType].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : 'Dispositivo autenticado';
}

function formatSessionLocation(session: ApiSession): string {
    const parts = [session.city, session.region, session.country].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'Localização não identificada';
}

function formatSessionDate(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
    });
}

export function ProfilePage() {
    const [activeTab, setActiveTab] = useState<ProfileTab>('personal');
    const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

    const { data: currentUser } = useCurrentUser();
    const { data: sessions = [], isLoading: loadingSessions } = useActiveSessions(
        activeTab === 'security',
    );
    const updateProfileMutation = useUpdateOwnProfile();
    const changePasswordMutation = useChangePassword();
    const revokeSessionMutation = useRevokeSession();
    const logoutOtherDevicesMutation = useLogoutOtherDevices();

    const theme = useAppStore((s) => s.theme);
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useAppStore((s) => s.seasonalPreviewOverride);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || 'floating';
    const setTheme = useAppStore((s) => s.setTheme);
    const setPrimaryColor = useAppStore((s) => s.setPrimaryColor);
    const resetPrimaryColor = useAppStore((s) => s.resetPrimaryColor);
    const setReducedMotion = useAppStore((s) => s.setReducedMotion);
    const setSeasonalEffectsEnabled = useAppStore((s) => s.setSeasonalEffectsEnabled);
    const setSeasonalPreviewOverride = useAppStore((s) => s.setSeasonalPreviewOverride);
    const setSidebarVariant = useAppStore((s) => s.setSidebarVariant);
    const addToast = useAppStore((s) => s.addToast);

    const [notifySecurityAlerts, setNotifySecurityAlerts] = useState(true);
    const [notifyPermissionChanges, setNotifyPermissionChanges] = useState(true);
    const [hexDraft, setHexDraft] = useState<{ source: string; value: string } | null>(null);

    const displayedHex =
        hexDraft && hexDraft.source === primaryColor ? hexDraft.value : primaryColor.toUpperCase();

    const isDefaultPrimaryColor = primaryColor.toLowerCase() === DEFAULT_PRIMARY_COLOR;

    const handleHexInputChange = (value: string) => {
        const upper = value.toUpperCase();
        const normalized = normalizeHex(upper);
        if (normalized) {
            setHexDraft(null);
            setPrimaryColor(normalized);
            return;
        }
        setHexDraft({ source: primaryColor, value: upper });
    };

    const handleResetPrimaryColor = () => {
        resetPrimaryColor();
        addToast({
            variant: 'info',
            title: 'Cor padrão restaurada',
            description: `A cor primária voltou para o padrão original (${DEFAULT_PRIMARY_COLOR.toUpperCase()}).`,
        });
    };

    const profileForm = useForm<ProfileFormValues>({
        resolver: zodResolver(profileSchema),
        values: {
            firstName: currentUser?.firstName ?? '',
            lastName: currentUser?.lastName ?? '',
            phone: currentUser?.phone ?? '',
        },
    });

    const passwordForm = useForm<ChangePasswordFormValues>({
        resolver: zodResolver(changePasswordSchema),
        defaultValues: {
            currentPassword: '',
            newPassword: '',
            confirmPassword: '',
        },
    });

    const watchedNewPassword =
        useWatch({ control: passwordForm.control, name: 'newPassword' }) || '';
    const strength = evaluatePasswordStrength(watchedNewPassword);

    const { onBlur: handleFirstNameBlur, ...firstNameField } = profileForm.register('firstName');
    const { onBlur: handleLastNameBlur, ...lastNameField } = profileForm.register('lastName');

    const handleProfileCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeWords(event.target.value);
            if (formatted !== event.target.value) {
                profileForm.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        profileForm.formState.isSubmitted ||
                        Boolean(profileForm.formState.errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const onSaveProfile = async (values: ProfileFormValues) => {
        try {
            await updateProfileMutation.mutateAsync({
                firstName: values.firstName,
                lastName: values.lastName,
                phone: values.phone.trim() ? values.phone.trim() : null,
            });
            addToast({
                variant: 'success',
                title: 'Perfil atualizado',
                description: 'Suas informações pessoais foram salvas e sincronizadas.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar',
                description: getApiErrorMessage(error, 'Verifique os campos e tente novamente.'),
            });
        }
    };

    const onSavePassword = async (values: ChangePasswordFormValues) => {
        try {
            await changePasswordMutation.mutateAsync({
                oldPassword: values.currentPassword,
                newPassword: values.newPassword,
                passwordConfirmation: values.confirmPassword,
            });
            passwordForm.reset();
            addToast({
                variant: 'success',
                title: 'Senha alterada',
                description:
                    'Sua nova senha já está ativa e as sessões em outros dispositivos foram encerradas.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Falha ao alterar senha',
                description: getApiErrorMessage(
                    error,
                    'Verifique sua senha atual e tente novamente.',
                ),
            });
        }
    };

    const handleRevokeSession = async (session: ApiSession) => {
        setRevokingSessionId(session.id);
        try {
            await revokeSessionMutation.mutateAsync(session.id);
            addToast({
                variant: 'info',
                title: 'Sessão encerrada',
                description: `Acesso revogado em ${formatSessionDevice(session)}.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível encerrar a sessão',
                description: getApiErrorMessage(error),
            });
        } finally {
            setRevokingSessionId(null);
        }
    };

    const handleLogoutOtherDevices = async () => {
        try {
            const result = await logoutOtherDevicesMutation.mutateAsync();
            addToast({
                variant: 'success',
                title: 'Outros dispositivos desconectados',
                description: result.message,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível desconectar outros dispositivos',
                description: getApiErrorMessage(error),
            });
        }
    };

    const tabs: { id: ProfileTab; label: string; icon: typeof User }[] = [
        { id: 'personal', label: 'Dados pessoais', icon: User },
        { id: 'security', label: 'Segurança e 2FA', icon: ShieldCheck },
        { id: 'privacy', label: 'Privacidade', icon: FileCheck2 },
        { id: 'preferences', label: 'Preferências', icon: SlidersHorizontal },
    ];

    const themeOptions: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
        { id: 'light', label: 'Claro', icon: Sun },
        { id: 'dark', label: 'Escuro', icon: Moon },
        { id: 'system', label: 'Sistema', icon: Monitor },
    ];

    const sidebarVariantOptions: {
        id: SidebarVariant;
        label: string;
        description: string;
    }[] = [
        {
            id: 'floating',
            label: 'Flutuante',
            description: 'Destacada com cantos arredondados e margens ao redor.',
        },
        {
            id: 'docked',
            label: 'Acoplada',
            description: 'Fixada sem margens nas bordas esquerda, topo e base.',
        },
    ];

    const displayName = currentUser
        ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
        : 'Carregando...';
    const twoFactorEnabled = Boolean(currentUser?.isTwoFactorEnabled);
    const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;
    const identitySubtitleParts = currentUser
        ? [
              currentUser.isSuperUser ? 'Super Administrador' : 'Conta corporativa',
              currentUser.isEmailConfirmed ? 'E-mail verificado' : 'E-mail pendente',
          ]
        : [];

    return (
        <div className="space-y-6">
            <section>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Perfil
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Gerencie seus dados de conta, autenticação em dois fatores, privacidade (LGPD),
                    sessões ativas e acessibilidade.
                </p>
            </section>

            {/* Profile Identity Strip */}
            <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-4 min-w-0">
                    <Avatar name={displayName} src={undefined} size="xl" />
                    <div className="min-w-0">
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                            {displayName}
                        </h2>
                        {currentUser?.email && (
                            <p className="text-sm text-slate-600 dark:text-slate-400 truncate">
                                {currentUser.email}
                            </p>
                        )}
                        {identitySubtitleParts.length > 0 && (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {identitySubtitleParts.join(' · ')}
                            </p>
                        )}
                    </div>
                </div>
            </section>

            {/* Accessible Tabs */}
            <div
                role="tablist"
                aria-label="Seções do perfil"
                className="flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 w-full sm:w-fit"
            >
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'flex min-h-10.5 items-center gap-2 rounded-lg px-4 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                                active
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Tab 1: Personal Data */}
            {activeTab === 'personal' && (
                <section
                    role="tabpanel"
                    aria-label="Dados pessoais"
                    className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                    <form
                        onSubmit={profileForm.handleSubmit(onSaveProfile)}
                        noValidate
                        className="space-y-5"
                    >
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Primeiro Nome"
                                autoComplete="given-name"
                                requiredMark
                                error={profileForm.formState.errors.firstName?.message}
                                {...firstNameField}
                                onBlur={handleProfileCapitalizeOnBlur(
                                    'firstName',
                                    handleFirstNameBlur,
                                )}
                            />
                            <Input
                                label="Último Nome"
                                autoComplete="family-name"
                                requiredMark
                                error={profileForm.formState.errors.lastName?.message}
                                {...lastNameField}
                                onBlur={handleProfileCapitalizeOnBlur(
                                    'lastName',
                                    handleLastNameBlur,
                                )}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="E-mail"
                                type="email"
                                autoComplete="email"
                                value={currentUser?.email ?? ''}
                                disabled
                                readOnly
                                helperText="Para alterar o e-mail, solicite à administração."
                            />
                            <Input
                                label="Telefone"
                                type="tel"
                                autoComplete="tel"
                                placeholder="(11) 99999-9999"
                                helperText="Opcional. Usado para contato interno da administração."
                                error={profileForm.formState.errors.phone?.message}
                                {...profileForm.register('phone')}
                            />
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={
                                    !profileForm.formState.isDirty ||
                                    updateProfileMutation.isPending
                                }
                                onClick={() => profileForm.reset()}
                            >
                                Restaurar
                            </Button>
                            <Button
                                type="submit"
                                disabled={!profileForm.formState.isDirty}
                                loading={updateProfileMutation.isPending}
                            >
                                Salvar alterações
                            </Button>
                        </div>
                    </form>
                </section>
            )}

            {/* Tab 2: Security & 2FA */}
            {activeTab === 'security' && (
                <div role="tabpanel" aria-label="Segurança e 2FA" className="space-y-6">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        {/* Password update */}
                        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Alterar senha
                            </h3>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Use uma combinação forte com letras maiúsculas, números e símbolos.
                            </p>

                            <form
                                onSubmit={passwordForm.handleSubmit(onSavePassword)}
                                noValidate
                                className="mt-5 space-y-4"
                            >
                                <Input
                                    label="Senha atual"
                                    type="password"
                                    requiredMark
                                    error={passwordForm.formState.errors.currentPassword?.message}
                                    {...passwordForm.register('currentPassword')}
                                />
                                <div className="space-y-2">
                                    <Input
                                        label="Nova senha"
                                        type="password"
                                        requiredMark
                                        error={passwordForm.formState.errors.newPassword?.message}
                                        {...passwordForm.register('newPassword')}
                                    />
                                    {watchedNewPassword && (
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            Força estimada:{' '}
                                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                                                {strength.label}
                                            </strong>
                                        </p>
                                    )}
                                </div>
                                <Input
                                    label="Confirmar nova senha"
                                    type="password"
                                    requiredMark
                                    error={passwordForm.formState.errors.confirmPassword?.message}
                                    {...passwordForm.register('confirmPassword')}
                                />
                                <Button type="submit" loading={changePasswordMutation.isPending}>
                                    Atualizar senha
                                </Button>
                            </form>
                        </section>

                        {/* 2FA Settings */}
                        <TwoFactorSecurityCard
                            isTabActive={activeTab === 'security'}
                            initialEnabled={twoFactorEnabled}
                        />
                    </div>

                    {/* Active Sessions */}
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Sessões ativas ({sessions.length})
                                </h3>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                    Dispositivos autenticados atualmente na sua conta.
                                </p>
                            </div>

                            {otherSessionsCount > 0 && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    loading={logoutOtherDevicesMutation.isPending}
                                    leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={handleLogoutOtherDevices}
                                >
                                    Encerrar outras sessões ({otherSessionsCount})
                                </Button>
                            )}
                        </div>

                        {loadingSessions ? (
                            <div className="mt-4 flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>Carregando sessões ativas...</span>
                            </div>
                        ) : sessions.length === 0 ? (
                            <p className="mt-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                                Nenhuma sessão ativa encontrada no momento.
                            </p>
                        ) : (
                            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                                {sessions.map((session) => (
                                    <li
                                        key={session.id}
                                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex items-start gap-3">
                                            <Laptop
                                                className="h-5 w-5 text-slate-400 shrink-0 mt-0.5"
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                                                        {formatSessionDevice(session)}
                                                    </p>
                                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                        {session.isPersistent
                                                            ? 'Persistente'
                                                            : 'Sessão temporária'}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                                    {formatSessionLocation(session)} · IP{' '}
                                                    {session.ipAddress} · Iniciada em{' '}
                                                    {formatSessionDate(session.createdAt)}
                                                </p>
                                            </div>
                                        </div>

                                        {session.isCurrent ? (
                                            <span className="text-xs font-medium text-brand-700 dark:text-brand-400 whitespace-nowrap">
                                                Este dispositivo
                                            </span>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                loading={revokingSessionId === session.id}
                                                onClick={() => handleRevokeSession(session)}
                                            >
                                                Encerrar sessão
                                            </Button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {twoFactorEnabled && <TrustedDevicesCard enabled={activeTab === 'security'} />}
                </div>
            )}

            {/* Tab 3: Privacy & Consents (LGPD) */}
            {activeTab === 'privacy' && (
                <div role="tabpanel" aria-label="Privacidade e consentimentos">
                    <ConsentsPrivacyPanel enabled={activeTab === 'privacy'} />
                </div>
            )}

            {/* Tab 4: Preferences & Accessibility (persisted in localStorage) */}
            {activeTab === 'preferences' && (
                <section
                    role="tabpanel"
                    aria-label="Preferências e acessibilidade"
                    className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-6"
                >
                    <div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Aparência da interface
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Escolha o esquema de cores mais confortável para o seu ambiente de
                            trabalho.
                        </p>

                        <div className="mt-4 grid grid-cols-3 gap-3">
                            {themeOptions.map((opt) => {
                                const Icon = opt.icon;
                                const selected = theme === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => setTheme(opt.id)}
                                        className={cn(
                                            'flex min-h-14 flex-col sm:flex-row items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer',
                                            selected
                                                ? 'border-brand-700 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        <span>{opt.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Primary Color Palette */}
                    <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Cor primária do sistema
                                </h3>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                    Escolha uma cor na paleta ou defina um tom personalizado para
                                    botões, destaques e navegação ativa.
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isDefaultPrimaryColor}
                                onClick={handleResetPrimaryColor}
                                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="self-start shrink-0"
                            >
                                Restaurar padrão
                            </Button>
                        </div>

                        <div
                            role="group"
                            aria-label="Paleta de cores primárias sugeridas"
                            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                        >
                            {PRIMARY_COLOR_PRESETS.map((preset) => {
                                const selected =
                                    primaryColor.toLowerCase() === preset.hex.toLowerCase();
                                const fg = getAccessibleForeground(preset.hex);
                                return (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => setPrimaryColor(preset.hex)}
                                        className={cn(
                                            'flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer',
                                            selected
                                                ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                                : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                        )}
                                    >
                                        <span
                                            style={{ backgroundColor: preset.hex, color: fg }}
                                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                                            aria-hidden="true"
                                        >
                                            {selected && (
                                                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                            )}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                                {preset.name}
                                            </span>
                                            <span className="block font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400 tabular-nums">
                                                {preset.hex}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Custom Color Picker + Hex Input */}
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <div className="flex items-center gap-3">
                                <label
                                    htmlFor="custom-primary-color-picker"
                                    className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 shadow-xs"
                                    style={{ backgroundColor: primaryColor }}
                                    title="Abrir seletor livre de cor"
                                >
                                    <input
                                        id="custom-primary-color-picker"
                                        type="color"
                                        value={primaryColor}
                                        onChange={(e) => setPrimaryColor(e.target.value)}
                                        aria-label="Selecionar cor primária personalizada"
                                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                    />
                                </label>
                                <div>
                                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                        Cor personalizada
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Clique na amostra ao lado ou informe um código hexadecimal.
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <label htmlFor="custom-primary-color-hex" className="sr-only">
                                    Código hexadecimal da cor primária
                                </label>
                                <input
                                    id="custom-primary-color-hex"
                                    type="text"
                                    value={displayedHex}
                                    onChange={(e) => handleHexInputChange(e.target.value)}
                                    onBlur={() => setHexDraft(null)}
                                    maxLength={7}
                                    placeholder="#18284C"
                                    className="w-28 min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs font-medium uppercase text-slate-900 focus:border-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white tabular-nums"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Estilo da barra lateral
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Escolha entre a barra lateral flutuante com margens ou acoplada
                            diretamente às bordas da página.
                        </p>

                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {sidebarVariantOptions.map((opt) => {
                                const selected = sidebarVariant === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => {
                                            setSidebarVariant(opt.id);
                                            addToast({
                                                variant: 'info',
                                                title:
                                                    opt.id === 'docked'
                                                        ? 'Barra lateral acoplada'
                                                        : 'Barra lateral flutuante',
                                                description:
                                                    opt.id === 'docked'
                                                        ? 'A navegação lateral agora fica fixada sem margens externas.'
                                                        : 'A navegação lateral voltou ao formato flutuante com margens.',
                                            });
                                        }}
                                        className={cn(
                                            'flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                                            selected
                                                ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                                : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                        )}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'relative flex h-12 w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-100 dark:bg-slate-950',
                                                selected
                                                    ? 'border-brand-700/40 dark:border-brand-400/50'
                                                    : 'border-slate-200 dark:border-slate-700',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'bg-brand-700 dark:bg-brand-400',
                                                    opt.id === 'floating'
                                                        ? 'my-1.5 ml-1.5 w-3.5 rounded-sm'
                                                        : 'h-full w-4 rounded-none',
                                                )}
                                            />
                                            <span className="flex-1 p-1.5 space-y-1">
                                                <span className="block h-2 w-full rounded-xs bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80" />
                                                <span className="block h-4 w-full rounded-xs bg-white/70 dark:bg-slate-800/60" />
                                            </span>
                                        </span>

                                        <span className="min-w-0 flex-1">
                                            <span
                                                className={cn(
                                                    'block text-sm font-semibold',
                                                    selected
                                                        ? 'text-brand-700 dark:text-brand-200'
                                                        : 'text-slate-900 dark:text-white',
                                                )}
                                            >
                                                {opt.label}
                                            </span>
                                            <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                                {opt.description}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Efeitos sazonais
                                </h3>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                    Ativados automaticamente nas datas comemorativas (Ano Novo,
                                    Carnaval, Páscoa, São João, Halloween e Natal), com opção para
                                    testar fora de época.
                                </p>
                            </div>
                            {seasonalPreviewOverride !== 'auto' && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setSeasonalPreviewOverride('auto');
                                        addToast({
                                            variant: 'info',
                                            title: 'Modo automático restaurado',
                                            description:
                                                'Os efeitos sazonais voltaram a seguir o calendário atual.',
                                        });
                                    }}
                                    leftIcon={
                                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    className="self-start shrink-0"
                                >
                                    Voltar ao automático
                                </Button>
                            )}
                        </div>

                        <div className="flex items-center justify-between gap-4 py-1">
                            <div>
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                    Exibir efeitos sazonais
                                </p>
                                <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                                    {getSeasonalStatusMessage(
                                        seasonalEffectsEnabled,
                                        seasonalPreviewOverride,
                                    )}
                                </p>
                            </div>
                            <Switch
                                checked={seasonalEffectsEnabled}
                                onChange={(value) => {
                                    setSeasonalEffectsEnabled(value);
                                    addToast({
                                        variant: 'info',
                                        title: value
                                            ? 'Efeitos sazonais ativados'
                                            : 'Efeitos sazonais desativados',
                                        description: value
                                            ? 'As decorações sazonais estão habilitadas na interface.'
                                            : 'Todas as decorações sazonais foram ocultadas.',
                                    });
                                }}
                                ariaLabel="Ativar ou desativar efeitos sazonais"
                            />
                        </div>

                        {/* Out-of-season testing selector */}
                        <div className="space-y-2.5 pt-1">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    Modo de exibição e teste fora de época
                                </p>
                            </div>

                            <div
                                role="group"
                                aria-label="Selecionar efeito sazonal para testar"
                                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                            >
                                {(() => {
                                    const naturalTheme = getActiveSeasonalThemeForDate();
                                    const isAutoSelected =
                                        seasonalEffectsEnabled &&
                                        seasonalPreviewOverride === 'auto';
                                    return (
                                        <button
                                            type="button"
                                            aria-pressed={isAutoSelected}
                                            onClick={() => {
                                                if (!seasonalEffectsEnabled) {
                                                    setSeasonalEffectsEnabled(true);
                                                }
                                                setSeasonalPreviewOverride('auto');
                                                addToast({
                                                    variant: 'info',
                                                    title: 'Modo automático ativado',
                                                    description: naturalTheme
                                                        ? `Exibindo ${SEASONAL_THEMES[naturalTheme].label} conforme o calendário atual.`
                                                        : 'Os efeitos aparecerão automaticamente nas próximas datas comemorativas.',
                                                });
                                            }}
                                            className={cn(
                                                'flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                                                isAutoSelected
                                                    ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                            )}
                                        >
                                            <span
                                                aria-hidden="true"
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                            >
                                                <Calendar className="h-3.5 w-3.5" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                                    Automático
                                                </span>
                                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                    {naturalTheme
                                                        ? `Hoje: ${SEASONAL_THEMES[naturalTheme].label}`
                                                        : 'Pelo calendário'}
                                                </span>
                                            </span>
                                        </button>
                                    );
                                })()}

                                {SEASONAL_THEME_ORDER.map((themeId) => {
                                    const item = SEASONAL_THEMES[themeId];
                                    const selected =
                                        seasonalEffectsEnabled &&
                                        seasonalPreviewOverride === themeId;
                                    return (
                                        <button
                                            key={themeId}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() => {
                                                if (!seasonalEffectsEnabled) {
                                                    setSeasonalEffectsEnabled(true);
                                                }
                                                setSeasonalPreviewOverride(themeId);
                                                addToast({
                                                    variant: 'info',
                                                    title: `Testando: ${item.label}`,
                                                    description: `Efeito sazonal aplicado (${item.periodLabel}).`,
                                                });
                                            }}
                                            className={cn(
                                                'flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                                                selected
                                                    ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                            )}
                                        >
                                            <span
                                                aria-hidden="true"
                                                style={{ backgroundColor: item.swatchHex }}
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                                            >
                                                {selected ? (
                                                    <Check
                                                        className="h-3.5 w-3.5"
                                                        strokeWidth={2.5}
                                                    />
                                                ) : (
                                                    <span
                                                        className="h-2 w-2 rounded-full"
                                                        style={{ backgroundColor: item.accentHex }}
                                                    />
                                                )}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                                    {item.label}
                                                </span>
                                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                    {item.periodLabel}
                                                </span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Acessibilidade e notificações
                        </h3>

                        <div className="flex items-center justify-between gap-4 py-1">
                            <div>
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                    Reduzir animações de transição
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Minimiza movimentos entre telas e janelas modais, além de
                                    respeitar a configuração do sistema operacional.
                                </p>
                            </div>
                            <Switch
                                checked={reducedMotion}
                                onChange={(value) => {
                                    setReducedMotion(value);
                                    addToast({
                                        variant: 'info',
                                        title: value
                                            ? 'Animações reduzidas'
                                            : 'Animações padrão ativadas',
                                    });
                                }}
                                ariaLabel="Reduzir animações de transição"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-4 py-1">
                            <div>
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                    Alertas de segurança e novos logins
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Receba aviso por e-mail sempre que um novo dispositivo acessar
                                    sua conta.
                                </p>
                            </div>
                            <Switch
                                checked={notifySecurityAlerts}
                                onChange={(value) => {
                                    setNotifySecurityAlerts(value);
                                }}
                                ariaLabel="Receber alertas de segurança e novos logins"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-4 py-1">
                            <div>
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                    Alterações em perfis de permissão
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Notificar quando permissões críticas forem modificadas.
                                </p>
                            </div>
                            <Switch
                                checked={notifyPermissionChanges}
                                onChange={(value) => {
                                    setNotifyPermissionChanges(value);
                                }}
                                ariaLabel="Notificar alterações em perfis de permissão"
                            />
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}