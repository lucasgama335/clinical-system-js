import { Button } from '@/shared/components/ui/Button';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PermissionCatalogPaginationProps {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    disabled?: boolean;
    itemLabel?: string;
}

export function PermissionCatalogPagination({
    page,
    limit,
    total,
    totalPages,
    onPageChange,
    disabled = false,
    itemLabel = 'permissões',
}: PermissionCatalogPaginationProps) {
    if (total <= 0) return null;

    const safeTotalPages = Math.max(1, totalPages);
    const start = (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    return (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Mostrando{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                    {start}–{end}
                </strong>{' '}
                de{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                    {total}
                </strong>{' '}
                {itemLabel}
            </p>
            {safeTotalPages > 1 && (
                <div className="flex items-center gap-2">
                    <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        Página {page} de {safeTotalPages}
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={disabled || page <= 1}
                        onClick={() => onPageChange(Math.max(1, page - 1))}
                        leftIcon={<ChevronLeft className="h-4 w-4" aria-hidden="true" />}
                    >
                        Anterior
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={disabled || page >= safeTotalPages}
                        onClick={() => onPageChange(Math.min(safeTotalPages, page + 1))}
                        rightIcon={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
                    >
                        Próxima
                    </Button>
                </div>
            )}
        </div>
    );
}
