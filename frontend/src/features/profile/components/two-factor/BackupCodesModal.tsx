import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { APP_NAME } from '@/shared/config/appConfig';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useAppStore } from '@/shared/stores/appStore';
import { AlertTriangle, Check, Copy, Download } from 'lucide-react';

interface BackupCodesModalProps {
    open: boolean;
    codes: readonly string[];
    onClose: () => void;
}

export function BackupCodesModal({ open, codes, onClose }: BackupCodesModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { isCopied, copy } = useCopyToClipboard(2000);

    const handleCopyAll = async () => {
        const ok = await copy(codes.join('\n'), 'backup-codes');
        if (!ok) {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar os códigos',
                description: 'Use o botão "Baixar .txt" para salvar os códigos com segurança.',
            });
        }
    };

    const handleDownload = () => {
        const content = [
            `${APP_NAME} — Códigos de Recuperação 2FA (Uso Único)`,
            `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
            '',
            ...codes,
            '',
            'Guarde este arquivo em local seguro. Cada código só pode ser usado uma vez.',
        ].join('\n');

        const appSlug =
            APP_NAME.normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '') || 'app';
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${appSlug}-codigos-recuperacao-2fa.txt`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Salve seus códigos de recuperação"
            description="Estes códigos são exibidos apenas uma vez. Use-os caso perca acesso ao seu aplicativo autenticador."
        >
            <div className="space-y-5">
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                        Cada código só pode ser usado uma única vez. Salve-os em um gerenciador de
                        senhas ou local seguro antes de fechar esta janela.
                    </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                    {codes.map((code) => (
                        <div
                            key={code}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-center font-mono text-sm font-semibold tracking-wider text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                            {code}
                        </div>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleCopyAll()}
                            leftIcon={
                                isCopied('backup-codes') ? (
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                )
                            }
                        >
                            {isCopied('backup-codes') ? 'Copiados' : 'Copiar todos'}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={handleDownload}
                            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Baixar .txt
                        </Button>
                    </div>

                    <Button type="button" onClick={onClose}>
                        Já salvei os códigos
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
