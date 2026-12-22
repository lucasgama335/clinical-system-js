import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { formatDateTime } from '@/shared/utils/date';
import { formatPhoneMask } from '@/shared/utils/masks';
import { useAppStore } from '@/shared/stores/appStore';
import { Loader2, MessageCircle, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import {
    usePatientCommunicationConsentPolicy,
    useUpdatePatientWhatsappConsent,
} from '../api/whatsappApi';
import type { ApiPatient } from '@/features/patients/types';
import { calculateAge } from '@/features/patients/utils/clinical';

interface PatientCommunicationConsentCardProps {
    patient: ApiPatient;
    canUpdate: boolean;
}

type ConsentModalMode = 'grant' | 'revoke' | null;

export function PatientCommunicationConsentCard({
    patient,
    canUpdate,
}: PatientCommunicationConsentCardProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [modalMode, setModalMode] = useState<ConsentModalMode>(null);
    const [confirmed, setConfirmed] = useState(false);

    const policyQuery = usePatientCommunicationConsentPolicy(true);
    const updateMutation = useUpdatePatientWhatsappConsent();

    const policy = policyQuery.data;
    const optedIn = patient.whatsappOptIn === true;
    const age = calculateAge(patient.birthDate);
    const guardianRequired = patient.isIncapable || (age !== null && age < 18);
    const recipientPhone = guardianRequired ? patient.legalGuardianPhone : patient.phone;

    const closeModal = () => {
        if (updateMutation.isPending) return;
        setModalMode(null);
        setConfirmed(false);
    };

    const handleGrant = async () => {
        if (!policy) return;
        try {
            await updateMutation.mutateAsync({
                patientId: patient.id,
                whatsappOptIn: true,
                whatsappConsentVersion: policy.version,
            });
            addToast({
                variant: 'success',
                title: 'Consentimento registrado',
                description: `O aceite do termo v${policy.version} foi gravado no prontuário do paciente.`,
            });
            setModalMode(null);
            setConfirmed(false);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível registrar o consentimento',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleRevoke = async () => {
        try {
            await updateMutation.mutateAsync({ patientId: patient.id, whatsappOptIn: false });
            addToast({
                variant: 'success',
                title: 'Consentimento revogado',
                description:
                    'O paciente não receberá mais comunicações por WhatsApp ou e-mail de fallback.',
            });
            setModalMode(null);
            setConfirmed(false);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível revogar o consentimento',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <MessageCircle
                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                    aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Comunicações por WhatsApp e e-mail
                </h3>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        {optedIn ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                Consentimento ativo
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                                {patient.whatsappOptOutAt
                                    ? 'Consentimento revogado'
                                    : 'Sem consentimento'}
                            </span>
                        )}
                    </div>

                    {optedIn ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Aceite registrado em {formatDateTime(patient.whatsappOptInAt ?? '')} ·
                            termo versão {patient.whatsappConsentVersion ?? '—'} · origem:{' '}
                            {patient.whatsappOptInSource === 'reception'
                                ? 'recepção'
                                : (patient.whatsappOptInSource ?? '—')}
                            .
                        </p>
                    ) : patient.whatsappOptOutAt ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Revogado em {formatDateTime(patient.whatsappOptOutAt)}. Nenhuma mensagem
                            será enviada enquanto um novo consentimento não for registrado.
                        </p>
                    ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Nenhum consentimento registrado. O paciente não recebe lembretes de
                            consulta, convites de retorno nem orientações por WhatsApp.
                        </p>
                    )}

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {guardianRequired ? (
                            <>
                                Paciente menor de idade ou incapaz: as mensagens são enviadas ao
                                responsável legal
                                {patient.legalGuardianName ? ` (${patient.legalGuardianName})` : ''}
                                :{' '}
                                <span className="font-mono tabular-nums">
                                    {recipientPhone
                                        ? formatPhoneMask(recipientPhone)
                                        : 'telefone não informado'}
                                </span>
                                .
                            </>
                        ) : (
                            <>
                                Mensagens enviadas ao telefone cadastrado:{' '}
                                <span className="font-mono tabular-nums">
                                    {formatPhoneMask(patient.phone)}
                                </span>
                                . Em caso de falha, o e-mail cadastrado pode ser usado como
                                fallback.
                            </>
                        )}
                    </p>
                </div>

                {canUpdate && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                        {optedIn ? (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setModalMode('revoke')}
                                leftIcon={<ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Revogar consentimento
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setModalMode('grant')}
                                leftIcon={
                                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                }
                            >
                                Registrar consentimento
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {!canUpdate && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Somente usuários com permissão de edição de pacientes podem registrar ou revogar
                    o consentimento.
                </p>
            )}

            <Modal
                open={modalMode === 'grant'}
                onClose={closeModal}
                title="Registrar consentimento de comunicações"
                description="Leia o termo abaixo para o paciente (ou responsável legal) antes de confirmar."
                size="lg"
                dismissible={!updateMutation.isPending}
            >
                {policyQuery.isLoading ? (
                    <div className="flex items-center gap-2 py-6 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando termo vigente...</span>
                    </div>
                ) : policyQuery.isError || !policy ? (
                    <div className="space-y-4">
                        <p className="text-sm text-red-600 dark:text-red-400">
                            {getApiErrorMessage(
                                policyQuery.error,
                                'Não foi possível carregar o termo de consentimento.',
                            )}
                        </p>
                        <Button type="button" variant="secondary" onClick={closeModal}>
                            Fechar
                        </Button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {policy.title} · versão {policy.version}
                            </p>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {policy.summary}
                            </p>
                            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                                {policy.content}
                            </p>
                        </div>

                        <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={confirmed}
                                onChange={(event) => setConfirmed(event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600 dark:border-slate-600"
                            />
                            <span>
                                Confirmo que{' '}
                                {guardianRequired ? 'o responsável legal' : 'o paciente'} leu e
                                concordou com o termo acima. O registro ficará vinculado ao
                                prontuário com meu usuário e a data/hora.
                            </span>
                        </label>

                        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeModal}
                                disabled={updateMutation.isPending}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                onClick={() => void handleGrant()}
                                disabled={!confirmed}
                                loading={updateMutation.isPending}
                            >
                                Confirmar consentimento
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                open={modalMode === 'revoke'}
                onClose={closeModal}
                title="Revogar consentimento?"
                description="O paciente deixará de receber lembretes de consulta, convites de retorno e orientações por WhatsApp e e-mail de fallback."
                size="md"
                dismissible={!updateMutation.isPending}
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        As mensagens já enfileiradas para este paciente serão canceladas antes do
                        envio. Um novo consentimento poderá ser registrado depois, se o paciente
                        quiser voltar a receber.
                    </p>
                    <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={closeModal}
                            disabled={updateMutation.isPending}
                        >
                            Manter consentimento
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            onClick={() => void handleRevoke()}
                            loading={updateMutation.isPending}
                        >
                            Revogar consentimento
                        </Button>
                    </div>
                </div>
            </Modal>
        </section>
    );
}
