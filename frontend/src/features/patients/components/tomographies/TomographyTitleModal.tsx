import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useState, type FormEvent } from 'react';

interface TomographyTitleModalProps {
    initialTitle: string;
    loading?: boolean;
    onClose: () => void;
    onSave: (title: string) => Promise<void> | void;
}

export function TomographyTitleModal({
    initialTitle,
    loading = false,
    onClose,
    onSave,
}: TomographyTitleModalProps) {
    const [title, setTitle] = useState(initialTitle);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = title.trim();
        if (trimmed.length < 2) {
            setError('O título deve ter pelo menos 2 caracteres.');
            return;
        }
        if (trimmed.length > 200) {
            setError('O título deve ter no máximo 200 caracteres.');
            return;
        }
        setError(null);
        void onSave(trimmed);
    };

    return (
        <Modal
            open
            onClose={() => {
                if (!loading) onClose();
            }}
            title="Editar título da tomografia"
            description="O título fica visível na listagem e no cabeçalho do visualizador."
            size="md"
            dismissible={!loading}
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                    label="Título da tomografia"
                    requiredMark
                    autoFocus
                    maxLength={200}
                    placeholder="Ex.: Tomografia computadorizada de tórax"
                    value={title}
                    onChange={(event) => {
                        setTitle(event.target.value);
                        if (error) setError(null);
                    }}
                    error={error ?? undefined}
                    disabled={loading}
                />
                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={loading}
                    >
                        Cancelar
                    </Button>
                    <Button type="submit" loading={loading}>
                        Salvar título
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
