import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { cn } from '@/shared/utils/cn';
import { Lock, Loader2, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Modal } from '@/shared/components/ui/Modal';
import { usePermissionTemplateDetail, usePermissionTemplates } from '../api/permissionsQueries';
import type { ApiPermission } from '../types';
import { extractPermissionResource, groupPermissionsByResource } from '../utils/permissionUtils';

interface PermissionTemplateApplyModalProps {
    open: boolean;
    mode: 'department' | 'user';
    canManagePermission: (code: string) => boolean;
    onClose: () => void;
    onApply: (permissions: ApiPermission[]) => void;
}

const MODE_COPY: Record<
    PermissionTemplateApplyModalProps['mode'],
    { title: string; description: string; warning: string }
> = {
    department: {
        title: 'Aplicar modelo ao departamento',
        description: 'Escolha um modelo para copiar as permissões para a seleção do departamento.',
        warning:
            'As permissões atualmente selecionadas no departamento serão substituídas pelas permissões do modelo.',
    },
    user: {
        title: 'Aplicar modelo ao usuário',
        description:
            'Escolha um modelo para copiar as permissões para as permissões individuais do usuário.',
        warning:
            'As permissões diretas atuais serão substituídas pelo modelo e os conflitos em Bloquear serão removidos. Departamentos vinculados não serão alterados.',
    },
};

export function PermissionTemplateApplyModal({
    open,
    mode,
    canManagePermission,
    onClose,
    onApply,
}: PermissionTemplateApplyModalProps) {
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 250);
    const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

    const {
        data: templatesData,
        isLoading: loadingTemplates,
        isError: templatesError,
        refetch: refetchTemplates,
    } = usePermissionTemplates(
        { page: 1, limit: 100, search: debouncedSearch },
        open,
    );

    const {
        data: selectedTemplate,
        isLoading: loadingDetail,
        isError: detailError,
        refetch: refetchDetail,
    } = usePermissionTemplateDetail(selectedTemplateId ?? undefined, open && Boolean(selectedTemplateId));

    const templates = templatesData?.templates ?? [];

    const manageablePermissions = useMemo(
        () =>
            (selectedTemplate?.permissions ?? []).filter((permission) => canManagePermission(permission.code)),
        [canManagePermission, selectedTemplate?.permissions],
    );
    const ignoredCount = (selectedTemplate?.permissions.length ?? 0) - manageablePermissions.length;
    const groupedPreview = useMemo(
        () => groupPermissionsByResource(manageablePermissions),
        [manageablePermissions],
    );

    const copy = MODE_COPY[mode];

    const handleClose = () => {
        setSearch('');
        setSelectedTemplateId(null);
        onClose();
    };

    const handleApply = () => {
        if (!selectedTemplate || manageablePermissions.length === 0) return;
        onApply(manageablePermissions);
        handleClose();
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            title={copy.title}
            description={copy.description}
            size="lg"
        >
            <div className="space-y-4">
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    {copy.warning}
                </p>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                    <div className="space-y-2.5">
                        <SearchInput
                            surface="subtle"
                            value={search}
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setSelectedTemplateId(null);
                            }}
                            placeholder="Buscar modelo por nome..."
                            aria-label="Buscar modelos de permissões"
                        />

                        {loadingTemplates ? (
                            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-8 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>Carregando modelos...</span>
                            </div>
                        ) : templatesError ? (
                            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                                <p>Não foi possível carregar os modelos de permissões.</p>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetchTemplates()}
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : templates.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                {debouncedSearch
                                    ? 'Nenhum modelo corresponde à busca.'
                                    : 'Nenhum modelo de permissões cadastrado ainda.'}
                            </p>
                        ) : (
                            <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                                {templates.map((template) => {
                                    const active = selectedTemplateId === template.id;
                                    return (
                                        <li key={template.id}>
                                            <button
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => setSelectedTemplateId(template.id)}
                                                className={cn(
                                                    'w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors',
                                                    active
                                                        ? 'border-brand-500 bg-brand-50/70 ring-1 ring-brand-200 dark:border-brand-500/60 dark:bg-brand-500/15 dark:ring-brand-500/30'
                                                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60',
                                                )}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                        {template.name}
                                                    </span>
                                                    <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                        {template.permissionCount}
                                                    </span>
                                                </div>
                                                {template.description && (
                                                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                                        {template.description}
                                                    </p>
                                                )}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                        {!selectedTemplateId ? (
                            <p className="flex h-full min-h-40 items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
                                Selecione um modelo para visualizar as permissões.
                            </p>
                        ) : loadingDetail ? (
                            <div className="flex min-h-40 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>Carregando permissões do modelo...</span>
                            </div>
                        ) : detailError || !selectedTemplate ? (
                            <div className="space-y-2 p-2 text-xs text-red-700 dark:text-red-300">
                                <p>Não foi possível carregar o modelo selecionado.</p>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetchDetail()}
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                        {selectedTemplate.name}
                                    </h3>
                                    {selectedTemplate.description && (
                                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                            {selectedTemplate.description}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30">
                                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                        {manageablePermissions.length}{' '}
                                        {manageablePermissions.length === 1
                                            ? 'aplicável'
                                            : 'aplicáveis'}
                                    </span>
                                    {ignoredCount > 0 && (
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30">
                                            <Lock className="h-3 w-3" aria-hidden="true" />
                                            {ignoredCount} ignorada{ignoredCount === 1 ? '' : 's'} por falta de permissão
                                        </span>
                                    )}
                                </div>

                                {manageablePermissions.length === 0 ? (
                                    <p className="rounded-lg border border-dashed border-amber-300 px-3 py-6 text-center text-xs text-amber-800 dark:border-amber-800 dark:text-amber-200">
                                        Você não possui nenhuma das permissões deste modelo para aplicá-lo.
                                    </p>
                                ) : (
                                    <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                                        {groupedPreview.map(([resource, perms]) => (
                                            <div
                                                key={resource}
                                                className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                                            >
                                                <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                                                    {resource}
                                                </div>
                                                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                                    {perms.map((permission) => (
                                                        <li key={permission.id} className="px-3 py-1.5">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <code className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                                                                    {permission.code}
                                                                </code>
                                                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                                                    {extractPermissionResource(permission.code)}
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                {permission.description}
                                                            </p>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:justify-end dark:border-slate-800">
                    <Button type="button" variant="secondary" onClick={handleClose}>
                        Cancelar
                    </Button>
                    <Button
                        type="button"
                        onClick={handleApply}
                        disabled={!selectedTemplate || loadingDetail || manageablePermissions.length === 0}
                    >
                        Aplicar modelo
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
