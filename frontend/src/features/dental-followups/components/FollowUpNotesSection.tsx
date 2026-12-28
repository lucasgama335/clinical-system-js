import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Textarea } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { MessageSquarePlus, Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useAddDentalFollowupNote } from '../api/dentalFollowupsApi';
import type { DentalFollowupNote } from '../types';

interface FollowUpNotesSectionProps {
    caseId: string;
    notes: readonly DentalFollowupNote[];
    disabled?: boolean;
}

export function FollowUpNotesSection({
    caseId,
    notes,
    disabled = false,
}: FollowUpNotesSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const addNoteMutation = useAddDentalFollowupNote();
    const [content, setContent] = useState('');
    const submittingRef = useRef(false);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (submittingRef.current || addNoteMutation.isPending) return;
        const trimmed = content.trim();
        if (!trimmed) return;
        submittingRef.current = true;
        try {
            await addNoteMutation.mutateAsync({ id: caseId, content: trimmed });
            setContent('');
            addToast({
                variant: 'success',
                title: 'Anotação adicionada',
                description: 'A anotação foi incluída no histórico do serviço.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível adicionar a anotação',
                description: getApiErrorMessage(error),
            });
        } finally {
            submittingRef.current = false;
        }
    };

    return (
        <div className="space-y-4">
            {!disabled && (
                <form
                    onSubmit={(e) => void handleSubmit(e)}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/30"
                >
                    <Textarea
                        label="Nova anotação"
                        value={content}
                        rows={3}
                        maxLength={5000}
                        disabled={addNoteMutation.isPending}
                        placeholder="Escreva uma anotação sobre o andamento do serviço..."
                        onChange={(event) => setContent(event.target.value)}
                    />
                    <div className="flex justify-end">
                        <Button
                            type="submit"
                            size="sm"
                            loading={addNoteMutation.isPending}
                            disabled={content.trim().length === 0}
                            leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Adicionar anotação
                        </Button>
                    </div>
                </form>
            )}

            {notes.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-900">
                    <MessageSquarePlus className="h-6 w-6 text-slate-400" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        Nenhuma anotação ainda
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        As anotações adicionadas aparecem aqui com autor e data.
                    </p>
                </div>
            ) : (
                <ol className="space-y-3">
                    {notes.map((note) => (
                        <li
                            key={note.id}
                            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                    {note.authorName}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                    {formatDateTime(note.createdAt)}
                                </span>
                            </div>
                            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                                {note.content}
                            </p>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}
