import { buildRoute } from '@/app/router/routeMeta';
import { cn } from '@/shared/utils/cn';
import {
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    FileText,
    FolderOpen,
    IdCard,
    ScanLine,
    Stethoscope,
    Wrench,
    type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { PATIENT_TOOLS_LIST } from '../utils/odontogram';
import { PATIENT_DOCUMENT_TYPE_LIST } from '../utils/patientDocuments';

const RECORD_TAB_BASE_CLASS =
    'relative inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-all whitespace-nowrap shrink-0';
const RECORD_TAB_ACTIVE_CLASS =
    'bg-white text-brand-700 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-brand-300 dark:ring-slate-700';
const RECORD_TAB_INACTIVE_CLASS =
    'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white';

const DROPDOWN_MENU_WIDTH = 272;

interface OpenPatientRecordDropdown {
    type: 'docs_exams' | 'tools' | 'record_info';
    top: number;
    left: number;
}

export interface PatientRecordTabItem {
    to: string;
    label: string;
    icon: LucideIcon;
    end: boolean;
}

interface PatientRecordTabsNavProps {
    patientId: string;
    tabs: readonly PatientRecordTabItem[];
    canViewClinical: boolean;
    canViewTomographies: boolean;
    canViewPatientFiles: boolean;
    canViewEvolutions: boolean;
    canViewBudgets: boolean;
}

function getDropdownPosition(triggerEl: HTMLButtonElement | null): {
    top: number;
    left: number;
} {
    const rect = triggerEl?.getBoundingClientRect();
    if (!rect) return { top: 0, left: 12 };
    return {
        top: rect.bottom + 6,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - DROPDOWN_MENU_WIDTH - 12)),
    };
}

function DropdownMenuItem({
    icon: Icon,
    label,
    sublabel,
    active,
    onSelect,
}: {
    icon: LucideIcon;
    label: string;
    sublabel?: string;
    active: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            role="menuitem"
            onClick={onSelect}
            className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                active
                    ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
            )}
        >
            <span className="inline-flex items-center gap-2 min-w-0">
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                {sublabel ? (
                    <span className="min-w-0">
                        <span className="block truncate">{label}</span>
                        <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                            {sublabel}
                        </span>
                    </span>
                ) : (
                    <span className="truncate">{label}</span>
                )}
            </span>
            {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        </button>
    );
}

export function PatientRecordTabsNav({
    patientId,
    tabs,
    canViewClinical,
    canViewTomographies,
    canViewPatientFiles,
    canViewEvolutions,
    canViewBudgets,
}: PatientRecordTabsNavProps) {
    const location = useLocation();
    const navigate = useNavigate();
    const docsDropdownId = useId();
    const toolsDropdownId = useId();
    const infoDropdownId = useId();
    const docsTriggerRef = useRef<HTMLButtonElement>(null);
    const toolsTriggerRef = useRef<HTMLButtonElement>(null);
    const infoTriggerRef = useRef<HTMLButtonElement>(null);
    const dropdownMenuRef = useRef<HTMLDivElement>(null);
    const tabsNavRef = useRef<HTMLElement>(null);
    const [tabsScrollState, setTabsScrollState] = useState({
        canScrollLeft: false,
        canScrollRight: false,
    });
    const [openDropdown, setOpenDropdown] = useState<OpenPatientRecordDropdown | null>(null);

    const toggleDropdown = (type: OpenPatientRecordDropdown['type']) => {
        setOpenDropdown((prev) => {
            if (prev?.type === type) return null;
            const triggerEl =
                type === 'docs_exams'
                    ? docsTriggerRef.current
                    : type === 'tools'
                      ? toolsTriggerRef.current
                      : infoTriggerRef.current;
            return { type, ...getDropdownPosition(triggerEl) };
        });
    };

    const navigateAndClose = (targetPath: string) => {
        setOpenDropdown(null);
        void navigate(targetPath);
    };

    const activeDropdownType = openDropdown?.type ?? null;

    useEffect(() => {
        if (!activeDropdownType) return;
        const triggerEl =
            activeDropdownType === 'docs_exams'
                ? docsTriggerRef.current
                : activeDropdownType === 'tools'
                  ? toolsTriggerRef.current
                  : infoTriggerRef.current;

        const updatePosition = () => {
            setOpenDropdown((prev) => {
                if (!prev || prev.type !== activeDropdownType) return prev;
                const nextPosition = getDropdownPosition(triggerEl);
                if (prev.top === nextPosition.top && prev.left === nextPosition.left) {
                    return prev;
                }
                return { ...prev, ...nextPosition };
            });
        };

        const handleMouseDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (triggerEl?.contains(target) || dropdownMenuRef.current?.contains(target)) {
                return;
            }
            setOpenDropdown(null);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpenDropdown(null);
                triggerEl?.focus();
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [activeDropdownType]);

    const scrollTabs = (direction: 'left' | 'right') => {
        tabsNavRef.current?.scrollBy({
            left: direction === 'left' ? -220 : 220,
            behavior: 'smooth',
        });
    };

    useEffect(() => {
        const navEl = tabsNavRef.current;
        if (!navEl) return;

        const updateScrollState = () => {
            const canScrollLeft = navEl.scrollLeft > 2;
            const canScrollRight = navEl.scrollLeft + navEl.clientWidth < navEl.scrollWidth - 2;
            setTabsScrollState((prev) =>
                prev.canScrollLeft === canScrollLeft && prev.canScrollRight === canScrollRight
                    ? prev
                    : { canScrollLeft, canScrollRight },
            );
        };

        updateScrollState();
        navEl.addEventListener('scroll', updateScrollState, { passive: true });
        window.addEventListener('resize', updateScrollState);

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(updateScrollState);
            resizeObserver.observe(navEl);
        }

        return () => {
            navEl.removeEventListener('scroll', updateScrollState);
            window.removeEventListener('resize', updateScrollState);
            resizeObserver?.disconnect();
        };
    }, [
        patientId,
        location.pathname,
        canViewClinical,
        canViewEvolutions,
        canViewTomographies,
        canViewPatientFiles,
        canViewBudgets,
    ]);

    const docsBase = buildRoute('patientRecordDocumentsBase', { patientId });
    const tomographiesBase = buildRoute('patientRecordTomographies', { patientId });
    const filesBase = buildRoute('patientRecordFiles', { patientId });
    const isDocsActive =
        (canViewClinical && location.pathname.startsWith(docsBase)) ||
        (canViewTomographies && location.pathname.startsWith(tomographiesBase)) ||
        (canViewPatientFiles && location.pathname.startsWith(filesBase));
    const activeDocItem = canViewClinical
        ? PATIENT_DOCUMENT_TYPE_LIST.find((item) => location.pathname === `${docsBase}/${item.slug}`)
        : undefined;
    const activeDocsBadge = activeDocItem
        ? activeDocItem.navLabel
        : canViewTomographies && location.pathname.startsWith(tomographiesBase)
          ? 'Tomografias'
          : canViewPatientFiles && location.pathname.startsWith(filesBase)
            ? 'Arquivos'
            : null;
    const isDocsOpen = openDropdown?.type === 'docs_exams';

    const toolsBase = buildRoute('patientRecordToolsBase', { patientId });
    const isToolsActive = location.pathname.startsWith(toolsBase);
    const activeToolItem = PATIENT_TOOLS_LIST.find(
        (item) =>
            location.pathname ===
                buildRoute('patientRecordTools', { patientId, toolSlug: item.slug }) ||
            (item.slug === PATIENT_TOOLS_LIST[0].slug && location.pathname === toolsBase),
    );
    const isToolsOpen = openDropdown?.type === 'tools';

    const registrationPath = buildRoute('patientRecordRegistration', { patientId });
    const clinicalProfilePath = buildRoute('patientRecordClinicalProfile', { patientId });
    const isRegistrationActive = location.pathname === registrationPath;
    const isClinicalProfileActive = canViewClinical && location.pathname === clinicalProfilePath;
    const isInfoActive = isRegistrationActive || isClinicalProfileActive;
    const isInfoOpen = openDropdown?.type === 'record_info';

    return (
        <>
            <div className="relative border-t border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40">
                {tabsScrollState.canScrollLeft && (
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center bg-linear-to-r from-slate-50 via-slate-50/90 to-transparent pl-1.5 pr-5 dark:from-slate-950 dark:via-slate-950/90">
                        <button
                            type="button"
                            aria-label="Rolar abas para a esquerda"
                            onClick={() => scrollTabs('left')}
                            className="pointer-events-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
                <nav
                    ref={tabsNavRef}
                    aria-label="Seções do prontuário"
                    className="sidebar-scroll flex gap-1 overflow-x-auto px-3 py-2 sm:px-4"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    cn(
                                        RECORD_TAB_BASE_CLASS,
                                        isActive
                                            ? RECORD_TAB_ACTIVE_CLASS
                                            : RECORD_TAB_INACTIVE_CLASS,
                                    )
                                }
                            >
                                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{tab.label}</span>
                            </NavLink>
                        );
                    })}
                    {(canViewClinical || canViewTomographies || canViewPatientFiles) && (
                        <button
                            ref={docsTriggerRef}
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={isDocsOpen}
                            aria-controls={isDocsOpen ? docsDropdownId : undefined}
                            onClick={() => toggleDropdown('docs_exams')}
                            className={cn(
                                RECORD_TAB_BASE_CLASS,
                                'cursor-pointer',
                                isDocsActive ? RECORD_TAB_ACTIVE_CLASS : RECORD_TAB_INACTIVE_CLASS,
                            )}
                        >
                            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Documentos &amp; Exames</span>
                            {activeDocsBadge && (
                                <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
                                    {activeDocsBadge}
                                </span>
                            )}
                            <ChevronDown
                                className={cn(
                                    'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                    isDocsOpen && 'rotate-180',
                                )}
                                aria-hidden="true"
                            />
                        </button>
                    )}
                    {canViewClinical && (
                        <button
                            ref={toolsTriggerRef}
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={isToolsOpen}
                            aria-controls={isToolsOpen ? toolsDropdownId : undefined}
                            onClick={() => toggleDropdown('tools')}
                            className={cn(
                                RECORD_TAB_BASE_CLASS,
                                'cursor-pointer',
                                isToolsActive ? RECORD_TAB_ACTIVE_CLASS : RECORD_TAB_INACTIVE_CLASS,
                            )}
                        >
                            <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Ferramentas</span>
                            {activeToolItem && (
                                <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
                                    {activeToolItem.label}
                                </span>
                            )}
                            <ChevronDown
                                className={cn(
                                    'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                    isToolsOpen && 'rotate-180',
                                )}
                                aria-hidden="true"
                            />
                        </button>
                    )}
                    <button
                        ref={infoTriggerRef}
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={isInfoOpen}
                        aria-controls={isInfoOpen ? infoDropdownId : undefined}
                        onClick={() => toggleDropdown('record_info')}
                        className={cn(
                            RECORD_TAB_BASE_CLASS,
                            'cursor-pointer sm:ml-auto',
                            isInfoActive ? RECORD_TAB_ACTIVE_CLASS : RECORD_TAB_INACTIVE_CLASS,
                        )}
                    >
                        <IdCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Cadastro</span>
                        {isInfoActive && (
                            <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
                                {isRegistrationActive ? 'Dados' : 'Perfil'}
                            </span>
                        )}
                        <ChevronDown
                            className={cn(
                                'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                isInfoOpen && 'rotate-180',
                            )}
                            aria-hidden="true"
                        />
                    </button>
                </nav>
                {tabsScrollState.canScrollRight && (
                    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center bg-linear-to-l from-slate-50 via-slate-50/90 to-transparent pl-5 pr-1.5 dark:from-slate-950 dark:via-slate-950/90">
                        <button
                            type="button"
                            aria-label="Rolar abas para a direita"
                            onClick={() => scrollTabs('right')}
                            className="pointer-events-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>

            {openDropdown?.type === 'docs_exams' &&
                (canViewClinical || canViewTomographies || canViewPatientFiles) &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={docsDropdownId}
                        role="menu"
                        aria-label="Documentos e exames do prontuário"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-66 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {canViewClinical &&
                            PATIENT_DOCUMENT_TYPE_LIST.map((item) => {
                                const targetPath = buildRoute('patientRecordDocuments', {
                                    patientId,
                                    documentSlug: item.slug,
                                });
                                const active =
                                    location.pathname === targetPath ||
                                    (item.slug === PATIENT_DOCUMENT_TYPE_LIST[0].slug &&
                                        location.pathname === docsBase);
                                return (
                                    <DropdownMenuItem
                                        key={item.type}
                                        icon={FileText}
                                        label={item.navLabel}
                                        active={active}
                                        onSelect={() => navigateAndClose(targetPath)}
                                    />
                                );
                            })}
                        {canViewClinical && (canViewTomographies || canViewPatientFiles) && (
                            <div
                                aria-hidden="true"
                                className="my-1 border-t border-slate-100 dark:border-slate-800"
                            />
                        )}
                        {canViewTomographies && (
                            <DropdownMenuItem
                                icon={ScanLine}
                                label="Tomografias"
                                active={location.pathname.startsWith(tomographiesBase)}
                                onSelect={() => navigateAndClose(tomographiesBase)}
                            />
                        )}
                        {canViewPatientFiles && (
                            <DropdownMenuItem
                                icon={FolderOpen}
                                label="Arquivos"
                                active={location.pathname.startsWith(filesBase)}
                                onSelect={() => navigateAndClose(filesBase)}
                            />
                        )}
                    </div>,
                    document.body,
                )}

            {openDropdown?.type === 'record_info' &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={infoDropdownId}
                        role="menu"
                        aria-label="Cadastro e perfil clínico"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        <DropdownMenuItem
                            icon={IdCard}
                            label="Dados cadastrais"
                            active={isRegistrationActive}
                            onSelect={() => navigateAndClose(registrationPath)}
                        />
                        {canViewClinical && (
                            <DropdownMenuItem
                                icon={Stethoscope}
                                label="Perfil clínico"
                                active={isClinicalProfileActive}
                                onSelect={() => navigateAndClose(clinicalProfilePath)}
                            />
                        )}
                    </div>,
                    document.body,
                )}

            {openDropdown?.type === 'tools' &&
                canViewClinical &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={toolsDropdownId}
                        role="menu"
                        aria-label="Ferramentas clínicas do prontuário"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-70 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {PATIENT_TOOLS_LIST.map((tool) => {
                            const targetPath = buildRoute('patientRecordTools', {
                                patientId,
                                toolSlug: tool.slug,
                            });
                            const active =
                                location.pathname === targetPath ||
                                (tool.slug === PATIENT_TOOLS_LIST[0].slug &&
                                    location.pathname === toolsBase);
                            return (
                                <DropdownMenuItem
                                    key={tool.id}
                                    icon={Wrench}
                                    label={tool.label}
                                    sublabel={tool.area}
                                    active={active}
                                    onSelect={() => navigateAndClose(targetPath)}
                                />
                            );
                        })}
                    </div>,
                    document.body,
                )}
        </>
    );
}
