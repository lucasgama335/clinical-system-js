import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { CreditCard, Percent, Stethoscope, Tags, Users, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ClinicalServicesSection } from '../components/ClinicalServicesSection';
import { PaymentMethodsSection } from '../components/PaymentMethodsSection';
import { ProfessionalCommissionsSection } from '../components/ProfessionalCommissionsSection';
import { ExpenseCategoriesSection } from '../expenses/components/ExpenseCategoriesSection';
import { FinancialPartnersSection } from '../expenses/components/FinancialPartnersSection';

type SettingsSubTab =
    'services' | 'payment-methods' | 'commissions' | 'partners' | 'expense-categories';

export function FinancialSettingsPage() {
    const { can } = useMyPermissions();

    const canViewServices =
        can(PERMISSIONS.SERVICES_SHOW) ||
        can(PERMISSIONS.SERVICES_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL);

    const canViewPaymentMethods =
        can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE) || can(PERMISSIONS.FINANCIAL_SHOW_ALL);

    const canViewCommissions =
        can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_SHOW);
    const canViewExpenses =
        can(PERMISSIONS.FINANCIAL_EXPENSES_SHOW) || can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE);
    const canManageExpenses = can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE);

    const availableTabs = useMemo(() => {
        const tabs: { id: SettingsSubTab; label: string; icon: typeof Stethoscope }[] = [];
        if (canViewServices) {
            tabs.push({ id: 'services', label: 'Catálogo de Serviços', icon: Stethoscope });
        }
        if (canViewPaymentMethods) {
            tabs.push({
                id: 'payment-methods',
                label: 'Meios de Pagamento e Taxas',
                icon: CreditCard,
            });
        }
        if (canViewCommissions) {
            tabs.push({ id: 'commissions', label: 'Regras de Repasse', icon: Percent });
        }
        if (canViewExpenses) {
            tabs.push({ id: 'partners', label: 'Clientes e Fornecedores', icon: Users });
            tabs.push({ id: 'expense-categories', label: 'Categorias de Despesa', icon: Tags });
        }
        return tabs;
    }, [canViewCommissions, canViewExpenses, canViewPaymentMethods, canViewServices]);

    const [selectedTab, setSelectedTab] = useState<SettingsSubTab | null>(null);

    if (availableTabs.length === 0) {
        return (
            <EmptyState
                icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
                title="Sem configurações disponíveis para o seu perfil"
                description="Você não possui permissão para visualizar as configurações financeiras."
            />
        );
    }

    const activeTab: SettingsSubTab =
        selectedTab && availableTabs.some((t) => t.id === selectedTab)
            ? selectedTab
            : availableTabs[0].id;

    return (
        <div className="space-y-4">
            <div
                role="tablist"
                aria-label="Seções de configuração financeira"
                className="flex flex-wrap gap-2"
            >
                {availableTabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => setSelectedTab(tab.id)}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer',
                                isActive
                                    ? 'border-brand-600 bg-white text-brand-900 shadow-xs dark:border-brand-400 dark:bg-slate-900 dark:text-brand-200'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-200',
                            )}
                        >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {activeTab === 'services' && <ClinicalServicesSection />}
            {activeTab === 'payment-methods' && <PaymentMethodsSection />}
            {activeTab === 'commissions' && <ProfessionalCommissionsSection />}
            {activeTab === 'partners' && <FinancialPartnersSection canManage={canManageExpenses} />}
            {activeTab === 'expense-categories' && (
                <ExpenseCategoriesSection canManage={canManageExpenses} />
            )}
        </div>
    );
}
