import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export interface PaginationProps {
    page: number;
    totalPages: number;
    onPageChange: (nextPage: number) => void;
    ariaLabel?: string;
    disabled?: boolean;
}

export function Pagination({
    page,
    totalPages,
    onPageChange,
    ariaLabel = 'Paginação',
    disabled = false,
}: PaginationProps) {
    if (totalPages <= 1) return null;

    return (
        <nav
            aria-label={ariaLabel}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
        >
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                Página <strong className="text-slate-900 dark:text-white">{page}</strong> de{' '}
                <strong className="text-slate-900 dark:text-white">{totalPages}</strong>
            </p>
            <div className="flex items-center gap-2">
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
                    disabled={disabled || page >= totalPages}
                    onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                    rightIcon={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
                >
                    Próxima
                </Button>
            </div>
        </nav>
    );
}
