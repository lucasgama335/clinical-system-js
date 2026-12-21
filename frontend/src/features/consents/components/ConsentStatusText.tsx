import { formatDateTime } from '@/shared/utils/date';
import { CheckCircle2, Clock, MinusCircle } from 'lucide-react';
import type { ApiUserConsent } from '../types';

interface ConsentStatusTextProps {
    activeConsent: ApiUserConsent | undefined;
    currentVersion: string;
    verboseOutdated?: boolean;
}

export function ConsentStatusText({
    activeConsent,
    currentVersion,
    verboseOutdated = false,
}: ConsentStatusTextProps) {
    if (activeConsent && activeConsent.version === currentVersion) {
        return (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Aceito em {formatDateTime(activeConsent.acceptedAt)}
            </span>
        );
    }

    if (activeConsent) {
        return (
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {verboseOutdated
                    ? `Versão anterior aceita (v${activeConsent.version}) — atualização pendente`
                    : `Versão anterior (v${activeConsent.version})`}
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Não aceito
        </span>
    );
}
