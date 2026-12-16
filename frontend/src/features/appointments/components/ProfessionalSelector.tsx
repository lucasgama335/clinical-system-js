import { Avatar } from '@/shared/components/ui/Avatar';
import { cn } from '@/shared/utils/cn';
import { Check, ChevronDown, Search, Star, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { AppointmentProfessionalOption, AppointmentVisibilityScope } from '../types';

const FAVORITES_STORAGE_PREFIX = 'vertice-schedule-favorite-professionals-v1:';
const MAX_QUICK_SHORTCUTS = 2;

type PopoverFilterTab = 'with-appointments' | 'all' | 'favorites';

interface ProfessionalSelectorProps {
    professionals: readonly AppointmentProfessionalOption[];
    selectedProfessionalId: string;
    currentUserId: string;
    visibilityScope: AppointmentVisibilityScope;
    countByProfessional: Readonly<Record<string, number>>;
    onSelectProfessionalId: (professionalId: string) => void;
}

function normalizeSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function loadFavoriteIds(userId: string): string[] {
    if (!userId) return [];
    try {
        const raw = window.localStorage.getItem(`${FAVORITES_STORAGE_PREFIX}${userId}`);
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed.filter((item): item is string => typeof item === 'string');
        }
        return [];
    } catch {
        return [];
    }
}

function saveFavoriteIds(userId: string, ids: string[]) {
    if (!userId) return;
    try {
        window.localStorage.setItem(`${FAVORITES_STORAGE_PREFIX}${userId}`, JSON.stringify(ids));
    } catch {
        // Ignora falhas de quota ou modo privado
    }
}

export function ProfessionalSelector({
    professionals,
    selectedProfessionalId,
    currentUserId,
    visibilityScope,
    countByProfessional,
    onSelectProfessionalId,
}: ProfessionalSelectorProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeTab, setActiveTab] = useState<PopoverFilterTab>('with-appointments');
    const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
        loadFavoriteIds(currentUserId),
    );
    const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

    const containerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const canSelectAll = visibilityScope === 'all';
    const hasMultipleOptions = canSelectAll || professionals.length > 1;
    const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

    const selectedProfessional = useMemo(
        () =>
            selectedProfessionalId === 'all'
                ? null
                : (professionals.find((p) => p.id === selectedProfessionalId) ?? null),
        [professionals, selectedProfessionalId],
    );

    useEffect(() => {
        if (!open) return;
        const handlePointerDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const timer = window.setTimeout(() => {
            searchInputRef.current?.focus();
        }, 10);
        return () => window.clearTimeout(timer);
    }, [open]);

    const toggleFavorite = (profId: string) => {
        setFavoriteIds((prev) => {
            const exists = prev.includes(profId);
            const next = exists ? prev.filter((id) => id !== profId) : [...prev, profId];
            saveFavoriteIds(currentUserId, next);
            return next;
        });
    };

    const withAppointmentsCount = useMemo(
        () => professionals.filter((p) => (countByProfessional[p.id] ?? 0) > 0).length,
        [professionals, countByProfessional],
    );

    const validFavoritesCount = useMemo(
        () => professionals.filter((p) => favoriteSet.has(p.id)).length,
        [professionals, favoriteSet],
    );

    const filteredProfessionals = useMemo(() => {
        const normalizedQuery = normalizeSearch(query);

        return [...professionals]
            .filter((prof) => {
                if (normalizedQuery) {
                    const haystack = normalizeSearch(`${prof.name} ${prof.subtitle ?? ''}`);
                    return haystack.includes(normalizedQuery);
                }
                if (
                    activeTab === 'with-appointments' &&
                    (countByProfessional[prof.id] ?? 0) === 0
                ) {
                    return false;
                }
                if (activeTab === 'favorites' && !favoriteSet.has(prof.id)) {
                    return false;
                }
                return true;
            })
            .sort((a, b) => {
                const aFav = favoriteSet.has(a.id) ? 1 : 0;
                const bFav = favoriteSet.has(b.id) ? 1 : 0;
                if (aFav !== bFav) return bFav - aFav;

                const aCount = countByProfessional[a.id] ?? 0;
                const bCount = countByProfessional[b.id] ?? 0;
                if (aCount !== bCount) return bCount - aCount;

                return a.name.localeCompare(b.name, 'pt-BR');
            });
    }, [professionals, query, activeTab, countByProfessional, favoriteSet]);

    const favoriteShortcuts = useMemo(() => {
        if (!hasMultipleOptions) return [];
        return professionals
            .filter((p) => favoriteSet.has(p.id) && p.id !== currentUserId)
            .slice(0, MAX_QUICK_SHORTCUTS);
    }, [hasMultipleOptions, professionals, favoriteSet, currentUserId]);

    const handleSelect = (professionalId: string) => {
        onSelectProfessionalId(professionalId);
        setOpen(false);
        setQuery('');
        setHighlightedIndex(-1);
    };

    const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setHighlightedIndex((prev) => Math.min(prev + 1, filteredProfessionals.length - 1));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setHighlightedIndex((prev) => Math.max(prev - 1, -1));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (highlightedIndex >= 0 && filteredProfessionals[highlightedIndex]) {
                handleSelect(filteredProfessionals[highlightedIndex].id);
            } else if (filteredProfessionals.length === 1) {
                handleSelect(filteredProfessionals[0].id);
            }
        }
    };

    const totalCount = countByProfessional.all ?? 0;
    const activeCount =
        selectedProfessionalId === 'all'
            ? totalCount
            : (countByProfessional[selectedProfessionalId] ?? 0);
    const isCurrentUserActive = selectedProfessionalId === currentUserId;
    const hasCurrentUserOption = professionals.some((p) => p.id === currentUserId);

    if (!hasMultipleOptions) {
        const selfProf = professionals.find((p) => p.id === currentUserId) ?? professionals[0];
        return (
            <div className="inline-flex min-h-10 items-center gap-2.5 rounded-lg border border-brand-700/40 bg-brand-50/50 px-3 text-xs dark:border-brand-500/40 dark:bg-brand-500/15">
                <Avatar
                    name={selfProf?.name ?? 'Minha agenda'}
                    size="sm"
                    className="h-6 w-6 text-[10px]"
                />
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Minha agenda:
                </span>
                <span className="font-semibold text-slate-950 dark:text-white truncate">
                    {selfProf?.name ?? 'Profissional'}
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {totalCount}
                </span>
            </div>
        );
    }

    return (
        <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div ref={containerRef} className="relative min-w-0 flex-1 sm:flex-initial">
                <div className="flex items-center">
                    <button
                        type="button"
                        onClick={() => {
                            setOpen((prev) => {
                                const nextOpen = !prev;
                                if (nextOpen) {
                                    setActiveTab(
                                        withAppointmentsCount > 0 ? 'with-appointments' : 'all',
                                    );
                                }
                                return nextOpen;
                            });
                            setHighlightedIndex(-1);
                        }}
                        aria-haspopup="listbox"
                        aria-expanded={open}
                        aria-label="Selecionar profissional da agenda"
                        className={cn(
                            'group inline-flex min-h-10 w-full sm:w-auto sm:min-w-65 max-w-full items-center justify-between gap-2.5 rounded-lg border px-3 text-left text-xs transition-colors cursor-pointer',
                            selectedProfessional
                                ? 'border-brand-700/60 bg-brand-50/60 text-slate-950 hover:border-brand-700 dark:border-brand-500/50 dark:bg-brand-500/15 dark:text-white'
                                : 'border-slate-200 bg-slate-50/70 text-slate-900 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:border-slate-600',
                        )}
                    >
                        <span className="flex items-center gap-2 min-w-0">
                            {selectedProfessional ? (
                                <Avatar
                                    name={selectedProfessional.name}
                                    size="sm"
                                    className="h-6 w-6 text-[10px] shrink-0"
                                />
                            ) : (
                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white shrink-0">
                                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                            )}

                            <span className="min-w-0 flex items-baseline gap-1.5 truncate">
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                                    Agenda de:
                                </span>
                                <span className="font-semibold text-slate-950 dark:text-white truncate">
                                    {selectedProfessional
                                        ? selectedProfessional.name
                                        : 'Todos os profissionais'}
                                </span>
                            </span>
                        </span>

                        <span className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                {activeCount}
                            </span>
                            <ChevronDown
                                className={cn(
                                    'h-4 w-4 text-slate-400 transition-transform',
                                    open && 'rotate-180 text-brand-700 dark:text-brand-300',
                                )}
                                aria-hidden="true"
                            />
                        </span>
                    </button>

                    {canSelectAll && selectedProfessional && (
                        <button
                            type="button"
                            onClick={() => handleSelect('all')}
                            aria-label="Voltar para todos os profissionais"
                            title="Mostrar todos os profissionais"
                            className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer shrink-0"
                        >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    )}
                </div>

                {open && (
                    <div
                        role="dialog"
                        aria-label="Filtrar agenda por profissional"
                        className="absolute left-0 top-[calc(100%+6px)] z-40 w-[min(calc(100vw-2rem),390px)] rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                    >
                        <div className="border-b border-slate-200/80 p-2.5 dark:border-slate-800">
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                />
                                <input
                                    ref={searchInputRef}
                                    type="search"
                                    value={query}
                                    onChange={(e) => {
                                        setQuery(e.target.value);
                                        setHighlightedIndex(-1);
                                    }}
                                    onKeyDown={handleSearchKeyDown}
                                    placeholder={`Buscar entre ${professionals.length} ${professionals.length === 1 ? 'profissional' : 'profissionais'}...`}
                                    aria-label="Buscar profissional"
                                    className="w-full min-h-9 rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-brand-700 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950 dark:focus:border-brand-400"
                                />
                                {query && (
                                    <button
                                        type="button"
                                        onClick={() => setQuery('')}
                                        aria-label="Limpar busca de profissional"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                    >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                )}
                            </div>

                            <div
                                role="tablist"
                                aria-label="Filtrar lista de profissionais"
                                className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100/80 p-0.5 dark:bg-slate-950/70"
                            >
                                {(
                                    [
                                        {
                                            id: 'with-appointments',
                                            label: 'Com agenda',
                                            count: withAppointmentsCount,
                                        },
                                        { id: 'all', label: 'Todos', count: professionals.length },
                                        {
                                            id: 'favorites',
                                            label: 'Favoritos',
                                            count: validFavoritesCount,
                                        },
                                    ] as const
                                ).map((tab) => {
                                    const active = activeTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => {
                                                setActiveTab(tab.id);
                                                setHighlightedIndex(-1);
                                            }}
                                            className={cn(
                                                'inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                                active
                                                    ? 'bg-white text-slate-950 shadow-2xs dark:bg-slate-800 dark:text-white'
                                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                            )}
                                        >
                                            <span>{tab.label}</span>
                                            <span className="font-mono text-[10px] tabular-nums opacity-70">
                                                {tab.count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {canSelectAll && (
                            <div className="border-b border-slate-200/75 p-1.5 dark:border-slate-800">
                                <button
                                    type="button"
                                    role="option"
                                    aria-selected={selectedProfessionalId === 'all'}
                                    onClick={() => handleSelect('all')}
                                    className={cn(
                                        'w-full flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                                        selectedProfessionalId === 'all'
                                            ? 'bg-brand-50/80 text-brand-950 dark:bg-brand-500/15 dark:text-brand-100'
                                            : 'text-slate-800 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span className="flex items-center gap-2.5 min-w-0">
                                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200 shrink-0">
                                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block font-semibold truncate">
                                                Todos os profissionais
                                            </span>
                                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                                Visão consolidada do período
                                            </span>
                                        </span>
                                    </span>
                                    <span className="flex items-center gap-2 shrink-0">
                                        <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                            {totalCount}
                                        </span>
                                        {selectedProfessionalId === 'all' && (
                                            <Check
                                                className="h-4 w-4 text-brand-700 dark:text-brand-300"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </span>
                                </button>
                            </div>
                        )}

                        <div
                            role="listbox"
                            aria-label="Lista de profissionais"
                            className="sidebar-scroll max-h-70 overflow-y-auto p-1.5 space-y-0.5"
                        >
                            {filteredProfessionals.length === 0 ? (
                                <div className="px-3 py-6 text-center">
                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                        {activeTab === 'favorites' && validFavoritesCount === 0
                                            ? 'Nenhum profissional favoritado ainda.'
                                            : activeTab === 'with-appointments' && !query.trim()
                                              ? 'Nenhum profissional com agenda neste período.'
                                              : 'Nenhum profissional encontrado.'}
                                    </p>
                                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        {activeTab === 'favorites' && validFavoritesCount === 0
                                            ? 'Clique na estrela ao lado de um nome para fixar atalhos rápidos.'
                                            : 'Tente buscar por outro nome ou acesse a aba Todos.'}
                                    </p>
                                </div>
                            ) : (
                                filteredProfessionals.map((prof, index) => {
                                    const active = selectedProfessionalId === prof.id;
                                    const highlighted = highlightedIndex === index;
                                    const isFav = favoriteSet.has(prof.id);
                                    const count = countByProfessional[prof.id] ?? 0;

                                    return (
                                        <div
                                            key={prof.id}
                                            className={cn(
                                                'flex items-center gap-1 rounded-lg transition-colors',
                                                active
                                                    ? 'bg-brand-50/80 dark:bg-brand-500/15'
                                                    : highlighted
                                                      ? 'bg-slate-100 dark:bg-slate-800'
                                                      : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/70',
                                            )}
                                        >
                                            <button
                                                type="button"
                                                role="option"
                                                aria-selected={active}
                                                onClick={() => handleSelect(prof.id)}
                                                className="flex flex-1 items-center justify-between gap-2.5 px-2.5 py-2 text-left text-xs min-w-0 cursor-pointer"
                                            >
                                                <span className="flex items-center gap-2.5 min-w-0">
                                                    <Avatar
                                                        name={prof.name}
                                                        size="sm"
                                                        className="h-7 w-7 text-[11px] shrink-0"
                                                    />
                                                    <span className="min-w-0">
                                                        <span
                                                            className={cn(
                                                                'block font-semibold truncate',
                                                                active
                                                                    ? 'text-brand-950 dark:text-brand-100'
                                                                    : 'text-slate-900 dark:text-slate-100',
                                                            )}
                                                        >
                                                            {prof.name}
                                                        </span>
                                                        {prof.subtitle && (
                                                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                                {prof.subtitle}
                                                            </span>
                                                        )}
                                                    </span>
                                                </span>

                                                <span className="flex items-center gap-2 shrink-0">
                                                    <span
                                                        className={cn(
                                                            'font-mono text-[11px] tabular-nums',
                                                            count > 0
                                                                ? 'font-semibold text-slate-700 dark:text-slate-300'
                                                                : 'text-slate-400 dark:text-slate-600',
                                                        )}
                                                    >
                                                        {count}
                                                    </span>
                                                    {active && (
                                                        <Check
                                                            className="h-4 w-4 text-brand-700 dark:text-brand-300"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleFavorite(prof.id);
                                                }}
                                                aria-label={
                                                    isFav
                                                        ? `Remover ${prof.name} dos favoritos`
                                                        : `Fixar ${prof.name} nos favoritos`
                                                }
                                                aria-pressed={isFav}
                                                title={
                                                    isFav
                                                        ? 'Remover dos favoritos'
                                                        : 'Fixar como favorito'
                                                }
                                                className={cn(
                                                    'mr-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer shrink-0',
                                                    isFav
                                                        ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                                                        : 'text-slate-300 hover:text-slate-500 hover:bg-slate-200/60 dark:text-slate-600 dark:hover:text-slate-300 dark:hover:bg-slate-700',
                                                )}
                                            >
                                                <Star
                                                    className={cn(
                                                        'h-3.5 w-3.5',
                                                        isFav && 'fill-current',
                                                    )}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        <div className="flex items-center justify-between border-t border-slate-200/75 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                            <span>Use ★ para fixar atalhos rápidos no topo</span>
                            <span className="font-mono tabular-nums">
                                {filteredProfessionals.length}/{professionals.length}
                            </span>
                        </div>
                    </div>
                )}
            </div>

            <div className="hidden sm:flex items-center gap-1.5">
                {hasCurrentUserOption && (
                    <button
                        type="button"
                        onClick={() =>
                            onSelectProfessionalId(
                                isCurrentUserActive
                                    ? canSelectAll
                                        ? 'all'
                                        : currentUserId
                                    : currentUserId,
                            )
                        }
                        aria-pressed={isCurrentUserActive}
                        className={cn(
                            'inline-flex min-h-9.5 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            isCurrentUserActive
                                ? 'border-brand-700 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                        )}
                    >
                        <span>Minha agenda</span>
                        <span
                            className={cn(
                                'font-mono text-[11px] tabular-nums',
                                isCurrentUserActive
                                    ? 'opacity-85'
                                    : 'text-slate-400 dark:text-slate-500',
                            )}
                        >
                            {countByProfessional[currentUserId] ?? 0}
                        </span>
                    </button>
                )}

                {favoriteShortcuts.map((prof) => {
                    const active = selectedProfessionalId === prof.id;
                    return (
                        <button
                            key={prof.id}
                            type="button"
                            onClick={() =>
                                onSelectProfessionalId(
                                    active
                                        ? canSelectAll
                                            ? 'all'
                                            : hasCurrentUserOption
                                              ? currentUserId
                                              : prof.id
                                        : prof.id,
                                )
                            }
                            aria-pressed={active}
                            className={cn(
                                'inline-flex min-h-9.5 max-w-47.5 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                active
                                    ? 'border-brand-700 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                            )}
                        >
                            <Star
                                className={cn(
                                    'h-3 w-3 shrink-0 fill-current',
                                    active ? 'text-amber-300' : 'text-amber-500',
                                )}
                                aria-hidden="true"
                            />
                            <span className="truncate">{prof.name}</span>
                            <span
                                className={cn(
                                    'font-mono text-[11px] tabular-nums shrink-0',
                                    active ? 'opacity-85' : 'text-slate-400 dark:text-slate-500',
                                )}
                            >
                                {countByProfessional[prof.id] ?? 0}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
