import { useCurrentUser } from '@/features/auth/api/authQueries';
import { ConsentsPrivacyPanel } from '@/features/consents/components/ConsentsPrivacyPanel';
import { AvatarUploadControl } from '@/features/uploads/components/AvatarUploadControl';
import { useRemoveUserAvatar, useUpdateUserAvatar } from '@/features/users/api/usersQueries';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { cn } from '@/shared/utils/cn';
import { FileCheck2, ShieldCheck, SlidersHorizontal, Stethoscope, User } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { PersonalDataTab } from '../components/PersonalDataTab';
import { PreferencesTab } from '../components/PreferencesTab';
import { ProfessionalDataTab } from '../components/ProfessionalDataTab';
import { SecurityTab } from '../components/SecurityTab';

type ProfileTab = 'personal' | 'professional' | 'security' | 'privacy' | 'preferences';

const VALID_TABS = new Set<ProfileTab>([
    'personal',
    'professional',
    'security',
    'privacy',
    'preferences',
]);

const PROFILE_TABS: readonly { id: ProfileTab; label: string; icon: typeof User }[] = [
    { id: 'personal', label: 'Dados pessoais', icon: User },
    { id: 'professional', label: 'Dados profissionais', icon: Stethoscope },
    { id: 'security', label: 'Segurança e 2FA', icon: ShieldCheck },
    { id: 'privacy', label: 'Privacidade', icon: FileCheck2 },
    { id: 'preferences', label: 'Preferências', icon: SlidersHorizontal },
];

export function ProfilePage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const updateAvatarMutation = useUpdateUserAvatar();
    const removeAvatarMutation = useRemoveUserAvatar();
    const tabParam = searchParams.get('tab') as ProfileTab | null;
    const activeTab: ProfileTab = tabParam && VALID_TABS.has(tabParam) ? tabParam : 'personal';
    const setActiveTab = (tab: ProfileTab) => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (tab === 'personal') {
                    next.delete('tab');
                } else {
                    next.set('tab', tab);
                }
                return next;
            },
            { replace: true },
        );
    };
    const { data: currentUser } = useCurrentUser();

    const displayName = currentUser
        ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
        : 'Carregando...';
    const twoFactorEnabled = Boolean(currentUser?.isTwoFactorEnabled);
    const professionalStamp = formatProfessionalCouncilLabel(currentUser);
    const identitySubtitleParts = currentUser
        ? [
              currentUser.isSuperUser ? 'Super Administrador' : 'Conta corporativa',
              currentUser.isEmailConfirmed ? 'E-mail verificado' : 'E-mail pendente',
              ...(professionalStamp ? [professionalStamp] : []),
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

            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <AvatarUploadControl
                    name={displayName}
                    avatarUrl={currentUser?.avatarUrl}
                    purpose="user_avatar"
                    size="xl"
                    variant="default"
                    disabled={!currentUser || !currentUser.isEmailConfirmed}
                    onUploadComplete={async (uploadId) => {
                        if (!currentUser) return null;
                        const updated = await updateAvatarMutation.mutateAsync({
                            id: currentUser.id,
                            uploadId,
                            isSelf: true,
                        });
                        return updated.avatarUrl;
                    }}
                    onRemoveAvatar={async () => {
                        if (!currentUser) return;
                        await removeAvatarMutation.mutateAsync({
                            id: currentUser.id,
                            isSelf: true,
                        });
                    }}
                >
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
                </AvatarUploadControl>
            </section>

            <div
                role="tablist"
                aria-label="Seções do perfil"
                className="flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 w-full sm:w-fit"
            >
                {PROFILE_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            id={`profile-tab-${tab.id}`}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-controls={`profile-panel-${tab.id}`}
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

            {activeTab === 'personal' && <PersonalDataTab />}

            {activeTab === 'professional' && <ProfessionalDataTab />}

            {activeTab === 'security' && (
                <div id="profile-panel-security" aria-labelledby="profile-tab-security">
                    <SecurityTab
                        isActive={activeTab === 'security'}
                        twoFactorEnabled={twoFactorEnabled}
                    />
                </div>
            )}

            {activeTab === 'privacy' && (
                <div
                    role="tabpanel"
                    id="profile-panel-privacy"
                    aria-labelledby="profile-tab-privacy"
                >
                    <ConsentsPrivacyPanel enabled={activeTab === 'privacy'} />
                </div>
            )}

            {activeTab === 'preferences' && <PreferencesTab />}
        </div>
    );
}
