import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { Clock, Send, Settings2 } from 'lucide-react';
import type { WhatsappSessionView } from '../schemas/whatsappResponseSchemas';
import { WhatsAppCard } from './WhatsAppPage';

const CATEGORY_ITEMS = [
    { key: 'alert', label: 'Avisos e lembretes' },
    { key: 'recommendation', label: 'Recomendações' },
    { key: 'recall', label: 'Retornos' },
] as const;

interface WhatsAppDailyUsageCardProps {
    session: WhatsappSessionView;
    onOpenSettings: () => void;
    className?: string;
}

export function WhatsAppDailyUsageCard({
    session,
    onOpenSettings,
    className,
}: WhatsAppDailyUsageCardProps) {
    const dailyLimit = session.limits.daily;
    const dailyPercent =
        dailyLimit === null
            ? null
            : dailyLimit > 0
              ? Math.min(100, Math.round((session.usage.today / dailyLimit) * 100))
              : session.usage.today > 0
                ? 100
                : 0;
    const hourlyTotal = session.limits.hourly;
    const hourlyPercent =
        hourlyTotal > 0
            ? Math.min(100, Math.round((session.usage.thisHour / hourlyTotal) * 100))
            : 0;

    const windowMessage = session.withinBusinessHours
        ? 'Agora é um horário permitido: as mensagens são enviadas conforme a fila.'
        : session.nextWindowStartsAt
          ? `Fora do horário de envio. A próxima janela abre em ${formatDateTime(session.nextWindowStartsAt)}.`
          : 'Fora do horário de envio. Ajuste os dias e horários nas configurações.';

    return (
        <WhatsAppCard
            className={className}
            title="Envios de hoje"
            description="Acompanhe o uso do limite diário e por categoria."
            icon={<Send className="h-5 w-5" aria-hidden="true" />}
        >
            <div className="space-y-5">
                <div className="space-y-2">
                    <div className="flex items-end justify-between gap-2">
                        <p className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
                            {session.usage.today}
                            <span className="ml-1.5 text-sm font-normal text-slate-500 dark:text-slate-400">
                                {dailyLimit === null
                                    ? 'mensagens enviadas hoje'
                                    : `de ${dailyLimit} mensagens`}
                            </span>
                        </p>
                        {dailyPercent !== null && (
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                {dailyPercent}%
                            </span>
                        )}
                    </div>
                    {dailyPercent !== null ? (
                        <>
                            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                    className={cn(
                                        'h-full rounded-full transition-all',
                                        dailyPercent >= 100
                                            ? 'bg-red-500'
                                            : 'bg-brand-600 dark:bg-brand-500',
                                    )}
                                    style={{ width: `${dailyPercent}%` }}
                                />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Limite diário configurado: {dailyLimit}
                            </p>
                        </>
                    ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Limite diário ilimitado — sem teto configurado.
                        </p>
                    )}
                </div>

                <div className="rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-slate-600 dark:text-slate-300">Na última hora</span>
                        <span className="font-medium text-slate-900 tabular-nums dark:text-white">
                            {session.usage.thisHour}{' '}
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                                de {hourlyTotal}
                            </span>
                        </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                            className={cn(
                                'h-full rounded-full transition-all',
                                hourlyPercent >= 100
                                    ? 'bg-red-500'
                                    : 'bg-brand-600 dark:bg-brand-500',
                            )}
                            style={{ width: `${hourlyPercent}%` }}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                    {CATEGORY_ITEMS.map((item) => (
                        <div
                            key={item.key}
                            className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                            <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                                {session.usage.todayByCategory[item.key]}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                                {item.label}
                            </p>
                        </div>
                    ))}
                </div>

                <div
                    className={cn(
                        'flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed',
                        session.withinBusinessHours
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                            : 'bg-slate-50 text-slate-600 dark:bg-slate-950/40 dark:text-slate-300',
                    )}
                >
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{windowMessage}</span>
                </div>

                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onOpenSettings}
                    leftIcon={<Settings2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="w-full text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                >
                    Ajustar limites e horários
                </Button>
            </div>
        </WhatsAppCard>
    );
}
