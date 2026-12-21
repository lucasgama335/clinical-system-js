import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import type { ConsentPolicyDefinition } from '../types';

interface ConsentPolicyModalProps {
    policy: ConsentPolicyDefinition | null;
    onClose: () => void;
    onAccept?: (policy: ConsentPolicyDefinition) => void;
    acceptLabel?: string;
}

export function ConsentPolicyModal({
    policy,
    onClose,
    onAccept,
    acceptLabel = 'Marcar como lido e aceito',
}: ConsentPolicyModalProps) {
    return (
        <Modal
            open={Boolean(policy)}
            onClose={onClose}
            title={policy?.title ?? ''}
            description={
                policy
                    ? `Versão ${policy.version} · Vigente desde ${policy.effectiveAt}`
                    : undefined
            }
            size="lg"
        >
            {policy && (
                <div className="space-y-5">
                    <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                        {policy.content}
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={onClose}>
                            Fechar
                        </Button>
                        {onAccept && (
                            <Button type="button" onClick={() => onAccept(policy)}>
                                {acceptLabel}
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}
