import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { DoorOpen, Loader2, MonitorPlay, ShieldAlert, Ticket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { QueueTicketsTab } from '../components/QueueTicketsTab';
import { ServiceLocationsTab } from '../components/ServiceLocationsTab';
import { TvDisplaysTab } from '../components/TvDisplaysTab';

type QueuePanelTab = 'tickets' | 'locations' | 'displays';

export function QueuePanelPage() {
    const { isLoading, can, canAny } = useMyPermissions();
    const [searchParams] = useSearchParams();
    const pairCode = searchParams.get('pairCode');
    const canViewTickets = canAny([PERMISSIONS.QUEUE_SHOW, PERMISSIONS.QUEUE_MANAGE]);
    const canManageTv = can(PERMISSIONS.TV_DISPLAYS_MANAGE);

    const tabs = useMemo(() => {
        const items: { id: QueuePanelTab; label: string; icon: typeof Ticket }[] = [];
        if (canViewTickets) items.push({ id: 'tickets', label: 'Senhas do Dia', icon: Ticket });
        if (canManageTv) {
            items.push({ id: 'locations', label: 'Salas e Guichês', icon: DoorOpen });
            items.push({ id: 'displays', label: 'Painéis de TV', icon: MonitorPlay });
        }
        return items;
    }, [canManageTv, canViewTickets]);

    const [selectedTab, setSelectedTab] = useState<QueuePanelTab | null>(null);
    const defaultTab: QueuePanelTab =
        pairCode && canManageTv ? 'displays' : canViewTickets ? 'tickets' : 'locations';
    const activeTab: QueuePanelTab =
        selectedTab && tabs.some((tab) => tab.id === selectedTab) ? selectedTab : defaultTab;

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando permissões do painel...</span>
            </div>
        );
    }

    if (tabs.length === 0) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui permissão para acessar o painel de senhas e TV."
            />
        );
    }

    return (
        <div className="space-y-5">
            <header className="space-y-1">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                    Painel TV
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                    Gerencie senhas, salas/guichês e painéis de chamada exibidos nas TVs da clínica.
                </p>
            </header>

            <div
                role="tablist"
                aria-label="Seções do Painel TV"
                className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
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
                            onClick={() => setSelectedTab(tab.id)}
                            className={cn(
                                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors',
                                active
                                    ? 'border-brand-600 text-brand-800 dark:border-brand-400 dark:text-brand-200'
                                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                            )}
                        >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {activeTab === 'tickets' && canViewTickets && <QueueTicketsTab />}
            {activeTab === 'locations' && canManageTv && <ServiceLocationsTab />}
            {activeTab === 'displays' && canManageTv && (
                <TvDisplaysTab initialPairCode={pairCode} />
            )}
        </div>
    );
}
