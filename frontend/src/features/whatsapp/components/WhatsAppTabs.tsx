import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { Bot, FileText, History, Megaphone, QrCode } from 'lucide-react';
import { Link } from 'react-router';

export type WhatsAppTabKey = 'connection' | 'automations' | 'templates' | 'campaigns' | 'messages';

interface WhatsAppTabsProps {
    active: WhatsAppTabKey;
}

export function WhatsAppTabs({ active }: WhatsAppTabsProps) {
    const { can } = useMyPermissions();
    const tabs: Array<{
        key: WhatsAppTabKey;
        to: string;
        label: string;
        icon: typeof QrCode;
    }> = [];

    if (can(PERMISSIONS.WHATSAPP_SESSION_MANAGE)) {
        tabs.push({ key: 'connection', to: APP_ROUTES.whatsapp, label: 'Conexão', icon: QrCode });
    }
    if (can(PERMISSIONS.WHATSAPP_RULES_MANAGE)) {
        tabs.push({
            key: 'automations',
            to: APP_ROUTES.whatsappAutomations,
            label: 'Automações',
            icon: Bot,
        });
    }
    if (can(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE)) {
        tabs.push({
            key: 'templates',
            to: APP_ROUTES.whatsappTemplates,
            label: 'Modelos',
            icon: FileText,
        });
    }
    if (can(PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE)) {
        tabs.push({
            key: 'campaigns',
            to: APP_ROUTES.whatsappCampaigns,
            label: 'Campanhas',
            icon: Megaphone,
        });
    }
    if (can(PERMISSIONS.WHATSAPP_MESSAGES_SHOW)) {
        tabs.push({
            key: 'messages',
            to: APP_ROUTES.whatsappMessages,
            label: 'Histórico',
            icon: History,
        });
    }

    if (tabs.length <= 1) {
        return null;
    }

    return (
        <nav
            aria-label="Seções do WhatsApp"
            className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            <div className="inline-flex min-w-full gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-xs sm:min-w-0 dark:border-slate-800 dark:bg-slate-900">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = tab.key === active;
                    return (
                        <Link
                            key={tab.key}
                            to={tab.to}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:flex-none',
                                isActive
                                    ? 'bg-brand-700 text-white shadow-xs dark:bg-brand-600'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                            )}
                        >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                            <span>{tab.label}</span>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}
