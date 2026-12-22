import { useAppStore } from '@/shared/stores/appStore';
import type { ThemeMode } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { Monitor, Moon, Palette, Sun, type LucideIcon } from 'lucide-react';
import { PreferenceCard, PreferenceCheckBadge } from './PreferenceCard';
import {
    PREFERENCE_DESCRIPTION,
    PREFERENCE_IDLE_TITLE,
    PREFERENCE_OPTION_BASE,
    PREFERENCE_OPTION_IDLE,
    PREFERENCE_OPTION_SELECTED,
    PREFERENCE_SELECTED_TITLE,
} from './preferenceStyles';
import { ThemePreview } from './ThemePreview';

const THEME_OPTIONS: readonly {
    id: ThemeMode;
    label: string;
    description: string;
    icon: LucideIcon;
}[] = [
    {
        id: 'light',
        label: 'Claro',
        description: 'Interface clara, com superfícies brancas e fundo suave.',
        icon: Sun,
    },
    {
        id: 'dark',
        label: 'Escuro',
        description: 'Reduz o cansaço visual em ambientes com pouca luz.',
        icon: Moon,
    },
    {
        id: 'system',
        label: 'Sistema',
        description: 'Acompanha automaticamente o tema configurado no dispositivo.',
        icon: Monitor,
    },
];

export function AppearanceSection() {
    const theme = useAppStore((s) => s.theme);
    const setTheme = useAppStore((s) => s.setTheme);

    return (
        <PreferenceCard
            icon={Palette}
            title="Aparência"
            description="Escolha o tema que deixa o sistema mais confortável para o seu dia a dia. A mudança é aplicada na hora e fica salva neste navegador."
        >
            <div
                role="group"
                aria-label="Tema da interface"
                className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
                {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const selected = theme === option.id;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setTheme(option.id)}
                            className={cn(
                                PREFERENCE_OPTION_BASE,
                                'flex-col p-3',
                                selected ? PREFERENCE_OPTION_SELECTED : PREFERENCE_OPTION_IDLE,
                            )}
                        >
                            <ThemePreview mode={option.id} />
                            <span className="mt-3 flex w-full items-start justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-2">
                                    <Icon
                                        className={cn(
                                            'h-4 w-4 shrink-0',
                                            selected
                                                ? 'text-brand-700 dark:text-brand-200'
                                                : 'text-slate-500 dark:text-slate-400',
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span
                                        className={cn(
                                            'text-sm font-semibold',
                                            selected
                                                ? PREFERENCE_SELECTED_TITLE
                                                : PREFERENCE_IDLE_TITLE,
                                        )}
                                    >
                                        {option.label}
                                    </span>
                                </span>
                                <PreferenceCheckBadge selected={selected} />
                            </span>
                            <span className={PREFERENCE_DESCRIPTION}>{option.description}</span>
                        </button>
                    );
                })}
            </div>
        </PreferenceCard>
    );
}
