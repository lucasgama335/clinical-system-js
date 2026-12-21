import { APP_ROUTES } from '@/app/router/routeMeta';
import { ArrowRight, CalendarDays, HeartPulse, User } from 'lucide-react';
import { Link } from 'react-router';

export interface ProfessionalQuickLinksCardProps {
    canViewSchedule: boolean;
    canViewPatients: boolean;
}

export function ProfessionalQuickLinksCard({
    canViewSchedule,
    canViewPatients,
}: ProfessionalQuickLinksCardProps) {
    const links = [
        ...(canViewSchedule
            ? [
                  {
                      to: APP_ROUTES.appointments,
                      label: 'Agenda',
                      description: 'Acompanhe seus atendimentos',
                      icon: CalendarDays,
                  },
              ]
            : []),
        ...(canViewPatients
            ? [
                  {
                      to: APP_ROUTES.patients,
                      label: 'Pacientes',
                      description: 'Acesse cadastros e prontuários',
                      icon: HeartPulse,
                  },
              ]
            : []),
        {
            to: APP_ROUTES.profile,
            label: 'Meu perfil',
            description: 'Dados, segurança e preferências',
            icon: User,
        },
    ];

    return (
        <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <header>
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                    Acesso rápido
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Atalhos para sua rotina.
                </p>
            </header>
            <nav aria-label="Atalhos do dashboard" className="mt-3 flex-1 space-y-1">
                {links.map((link) => {
                    const Icon = link.icon;
                    return (
                        <Link
                            key={link.to}
                            to={link.to}
                            className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium text-slate-900 dark:text-white">
                                    {link.label}
                                </span>
                                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                                    {link.description}
                                </span>
                            </span>
                            <ArrowRight
                                className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500 dark:text-slate-600 dark:group-hover:text-slate-300"
                                aria-hidden="true"
                            />
                        </Link>
                    );
                })}
            </nav>
        </section>
    );
}
