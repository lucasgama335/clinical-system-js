import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { Accessibility } from 'lucide-react';
import { PreferenceCard } from './PreferenceCard';

export function AccessibilitySection() {
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const setReducedMotion = useAppStore((s) => s.setReducedMotion);
    const addToast = useAppStore((s) => s.addToast);

    return (
        <PreferenceCard
            icon={Accessibility}
            title="Acessibilidade"
            description="Ajustes para deixar a interface mais confortável e previsível durante o uso."
        >
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Reduzir animações de transição
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Minimiza movimentos entre telas e janelas modais, além de respeitar a
                        configuração do sistema operacional.
                    </p>
                </div>
                <Switch
                    checked={reducedMotion}
                    onChange={(value) => {
                        setReducedMotion(value);
                        addToast({
                            variant: 'info',
                            title: value ? 'Animações reduzidas' : 'Animações padrão ativadas',
                        });
                    }}
                    ariaLabel="Reduzir animações de transição"
                />
            </div>
        </PreferenceCard>
    );
}
