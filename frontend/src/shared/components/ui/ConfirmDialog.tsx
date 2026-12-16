import { cn } from '@/shared/utils/cn';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
    title: string;
    description?: string;
    children?: ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'primary';
    loading?: boolean;
}

export function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title,
    description,
    children,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    variant = 'danger',
    loading = false,
}: ConfirmDialogProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title}
            description={description}
            size="sm"
            dismissible={!loading}
        >
            <div className="space-y-5">
                {children && (
                    <div className="text-sm text-slate-600 dark:text-slate-300">{children}</div>
                )}

                <div
                    className={cn(
                        'flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5',
                        Boolean(children) && 'pt-2 border-t border-slate-200 dark:border-slate-800',
                    )}
                >
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={loading}
                        onClick={onClose}
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        type="button"
                        variant={variant}
                        loading={loading}
                        onClick={() => void onConfirm()}
                    >
                        {confirmLabel}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}