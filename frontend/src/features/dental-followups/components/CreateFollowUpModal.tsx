import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { Info } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useCreateDentalFollowup } from '../api/dentalFollowupsApi';
import type { DentalFollowupOptions } from '../types';
import {
    FollowUpDentalServiceSearchField,
    FollowUpProfessionalSearchField,
} from './FollowUpCatalogSearchFields';
import { PatientSearchField, type PatientSelection } from './PatientSearchField';

interface CreateFollowUpModalProps {
    open: boolean;
    options: DentalFollowupOptions | undefined;
    onClose: () => void;
    onCreated: (createdCaseId: string) => void;
}

function CreateFollowUpForm({
    options,
    onClose,
    onCreated,
}: Omit<CreateFollowUpModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateDentalFollowup();
    const [patient, setPatient] = useState<PatientSelection | null>(null);
    const [professionalId, setProfessionalId] = useState('');
    const [serviceId, setServiceId] = useState('');
    const [description, setDescription] = useState('');
    const [formError, setFormError] = useState<string | null>(null);

    const submittingRef = useRef(false);
    const professionals = options?.professionals ?? [];
    const services = options?.services ?? [];

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (submittingRef.current || createMutation.isPending) return;
        submittingRef.current = true;
        try {
            setFormError(null);
            if (!patient) {
                setFormError('Selecione o paciente.');
                return;
            }
            if (!professionalId) {
                setFormError('Selecione o profissional responsável.');
                return;
            }
            if (!serviceId) {
                setFormError('Selecione um serviço odontológico.');
                return;
            }
            if (description.trim().length < 2) {
                setFormError('Informe a descrição do serviço com pelo menos 2 caracteres.');
                return;
            }
            try {
                const created = await createMutation.mutateAsync({
                    patientId: patient.id,
                    professionalId,
                    serviceId,
                    description: description.trim(),
                });
                addToast({
                    variant: 'success',
                    title: 'Serviço adicionado ao FollowUp',
                    description: `${patient.name} · ${created.serviceName} foi criado em Pré-laboratório.`,
                });
                onCreated(created.id);
                onClose();
            } catch (error) {
                setFormError(getApiErrorMessage(error));
            }
        } finally {
            submittingRef.current = false;
        }
    };

    return (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {formError && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                    {formError}
                </div>
            )}

            <PatientSearchField
                value={patient}
                onChange={setPatient}
                disabled={createMutation.isPending}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FollowUpProfessionalSearchField
                    professionals={professionals}
                    value={professionalId}
                    disabled={createMutation.isPending}
                    onChange={setProfessionalId}
                />
                <FollowUpDentalServiceSearchField
                    services={services}
                    value={serviceId}
                    disabled={createMutation.isPending || services.length === 0}
                    error={
                        services.length === 0
                            ? 'Não há serviços odontológicos ativos disponíveis.'
                            : undefined
                    }
                    onChange={setServiceId}
                />
            </div>

            {services.length === 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                        O FollowUp Odontológico utiliza somente serviços ativos com o tipo de
                        serviço <strong>Odontologia</strong>.
                    </span>
                </div>
            )}

            <Textarea
                label="Descrição do serviço"
                requiredMark
                value={description}
                rows={4}
                maxLength={5000}
                disabled={createMutation.isPending}
                placeholder="Descreva o procedimento, características do trabalho e detalhes importantes..."
                onChange={(event) => setDescription(event.target.value)}
            />

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                <Button
                    type="button"
                    variant="secondary"
                    onClick={onClose}
                    disabled={createMutation.isPending}
                >
                    Cancelar
                </Button>
                <Button
                    type="submit"
                    loading={createMutation.isPending}
                    disabled={services.length === 0}
                >
                    Criar serviço
                </Button>
            </div>
        </form>
    );
}

export function CreateFollowUpModal({
    open,
    options,
    onClose,
    onCreated,
}: CreateFollowUpModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Novo serviço odontológico"
            description="O serviço é criado em Pré-laboratório. Depois você poderá complementar rótulo, dentes, laboratório e anotações."
            size="lg"
        >
            {open && (
                <CreateFollowUpForm options={options} onClose={onClose} onCreated={onCreated} />
            )}
        </Modal>
    );
}
