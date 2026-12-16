import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { useAppStore } from '@/shared/stores/appStore';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { usePatientClinicalProfile } from '@/features/patients/api/clinicalProfileApi';
import { ClinicalProfileEditForm } from '../components/clinical-profile/ClinicalProfileEditForm';
import { ClinicalProfileView } from '../components/clinical-profile/ClinicalProfileView';
import type { ApiPatientClinicalProfile } from '../types';
import { usePatientRecordContext } from './patientRecordContext';

export function PatientClinicalProfileTab() {
    const { patient, canViewClinical, canUpdateClinical } = usePatientRecordContext();
    const addToast = useAppStore((s) => s.addToast);

    const [isEditing, setIsEditing] = useState(false);
    const [editingProfileSnapshot, setEditingProfileSnapshot] =
        useState<ApiPatientClinicalProfile | null>(null);
    const [isPreparingEdit, setIsPreparingEdit] = useState(false);
    const [reloadVersion, setReloadVersion] = useState(0);
    const [isReloadingLatest, setIsReloadingLatest] = useState(false);
    const editSessionIdRef = useRef(0);

    const {
        data: clinicalProfile,
        isLoading,
        isStale,
        isError,
        error,
        refetch,
    } = usePatientClinicalProfile(patient.id, canViewClinical);

    // Se o cache já expirou (> 60s), revalida antes de abrir o formulário para reduzir conflitos 409
    const handleStartEdit = async () => {
        if (!clinicalProfile) return;
        if (!isStale) {
            editSessionIdRef.current += 1;
            setEditingProfileSnapshot(clinicalProfile);
            setIsEditing(true);
            return;
        }

        const sessionId = ++editSessionIdRef.current;
        setIsPreparingEdit(true);
        try {
            const result = await refetch();
            if (editSessionIdRef.current !== sessionId) return;
            if (result.isError || !result.data) {
                addToast({
                    variant: 'error',
                    title: 'Não foi possível verificar a versão atual',
                    description: getApiErrorMessage(
                        result.error,
                        'Tente novamente antes de editar o perfil clínico.',
                    ),
                });
                return;
            }
            setEditingProfileSnapshot(result.data);
            setIsEditing(true);
        } finally {
            if (editSessionIdRef.current === sessionId) {
                setIsPreparingEdit(false);
            }
        }
    };

    // Só reinicia o formulário quando o refetch realmente trouxer uma versão válida, preservando edições em caso de falha de rede
    const handleReloadLatest = async () => {
        const sessionId = editSessionIdRef.current;
        setIsReloadingLatest(true);
        try {
            const result = await refetch();
            if (editSessionIdRef.current !== sessionId) return;
            if (result.isError || !result.data) {
                addToast({
                    variant: 'error',
                    title: 'Não foi possível recarregar o perfil clínico',
                    description: getApiErrorMessage(
                        result.error,
                        'Suas alterações em tela foram mantidas. Tente novamente em instantes.',
                    ),
                });
                return;
            }
            setEditingProfileSnapshot(result.data);
            setReloadVersion((prev) => prev + 1);
            addToast({
                variant: 'info',
                title: 'Versão atual carregada',
                description: 'O formulário foi atualizado com os dados mais recentes do servidor.',
            });
        } finally {
            if (editSessionIdRef.current === sessionId) {
                setIsReloadingLatest(false);
            }
        }
    };

    const handleCloseEdit = () => {
        editSessionIdRef.current += 1;
        setIsEditing(false);
        setEditingProfileSnapshot(null);
        setIsReloadingLatest(false);
    };

    if (!canViewClinical) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você precisa da permissão medical-records:show para visualizar o perfil clínico do paciente."
            />
        );
    }

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando perfil clínico...</span>
            </div>
        );
    }

    if (isError || !clinicalProfile) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Não foi possível carregar o perfil clínico"
                description={getApiErrorMessage(error)}
                action={
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    if (isEditing && canUpdateClinical && editingProfileSnapshot) {
        return (
            <ClinicalProfileEditForm
                key={`${patient.id}:${reloadVersion}`}
                patientId={patient.id}
                existingProfile={editingProfileSnapshot}
                isReloadingLatest={isReloadingLatest}
                onReloadLatest={handleReloadLatest}
                onCancel={handleCloseEdit}
                onSaved={handleCloseEdit}
            />
        );
    }

    return (
        <ClinicalProfileView
            profile={clinicalProfile}
            canUpdateClinical={canUpdateClinical}
            isPreparingEdit={isPreparingEdit}
            onStartEdit={() => void handleStartEdit()}
        />
    );
}
