import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { formatDateTime } from '@/shared/utils/date';
import { BellRing, ShieldAlert } from 'lucide-react';
import type { ApiUserNotice } from '../types';

interface NoticeDetailModalProps {
    notice: ApiUserNotice | null;
    onClose: () => void;
}

export function NoticeDetailModal({ notice, onClose }: NoticeDetailModalProps) {
    return (
        <Modal
            open={Boolean(notice)}
            onClose={onClose}
            title={notice?.title ?? 'Aviso'}
            description={notice ? `Publicado em ${formatDateTime(notice.createdAt)}` : undefined}
            size="md"
        >
            {notice && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-2">
                        {notice.isBlocking && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                Aviso bloqueante
                            </span>
                        )}
                        {notice.viewedAt && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                                Visualizado em {formatDateTime(notice.viewedAt)}
                            </span>
                        )}
                    </div>

                    <div className="whitespace-pre-line rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-4 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200">
                        {notice.message}
                    </div>

                    <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={onClose}>
                            Fechar
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
