import { useCurrentUser } from '@/features/auth/api/authQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import {
    BRAZILIAN_UFS,
    formatProfessionalCouncilLabel,
    HEALTH_COUNCILS,
} from '@/shared/constants/healthCouncils';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { FileCheck2 } from 'lucide-react';
import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useUpdateOwnProfile } from '../api/profileQueries';
import { professionalDataSchema, type ProfessionalDataFormValues } from '../schemas/profileSchemas';

export function ProfessionalDataTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const updateProfileMutation = useUpdateOwnProfile();

    const serverValues = useMemo<ProfessionalDataFormValues>(
        () => ({
            professionalCouncilType: currentUser?.professionalCouncilType ?? '',
            professionalCouncilState: currentUser?.professionalCouncilState ?? '',
            professionalCouncilNumber: currentUser?.professionalCouncilNumber ?? '',
            professionalRqe: currentUser?.professionalRqe ?? '',
        }),
        [
            currentUser?.professionalCouncilType,
            currentUser?.professionalCouncilState,
            currentUser?.professionalCouncilNumber,
            currentUser?.professionalRqe,
        ],
    );

    const {
        register,
        handleSubmit,
        reset,
        control,
        formState: { errors, isDirty },
    } = useForm<ProfessionalDataFormValues>({
        resolver: zodResolver(professionalDataSchema),
        values: serverValues,
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });

    const [councilType, councilState, councilNumber, rqe] = useWatch({
        control,
        name: [
            'professionalCouncilType',
            'professionalCouncilState',
            'professionalCouncilNumber',
            'professionalRqe',
        ],
    });

    const previewStamp = formatProfessionalCouncilLabel({
        professionalCouncilType: councilType,
        professionalCouncilState: councilState,
        professionalCouncilNumber: councilNumber,
        professionalRqe: rqe,
    });

    const displayName = currentUser
        ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
        : 'Profissional';

    const hasAnySavedOrTyped = Boolean(councilType || councilState || councilNumber || rqe);

    const submitPayload = async (values: ProfessionalDataFormValues) => {
        try {
            const updatedUser = await updateProfileMutation.mutateAsync({
                professionalCouncilType: values.professionalCouncilType.trim() || null,
                professionalCouncilState: values.professionalCouncilState.trim()
                    ? values.professionalCouncilState.trim().toUpperCase()
                    : null,
                professionalCouncilNumber: values.professionalCouncilNumber.trim() || null,
                professionalRqe: values.professionalRqe.trim() || null,
            });
            reset(
                {
                    professionalCouncilType: updatedUser.professionalCouncilType ?? '',
                    professionalCouncilState: updatedUser.professionalCouncilState ?? '',
                    professionalCouncilNumber: updatedUser.professionalCouncilNumber ?? '',
                    professionalRqe: updatedUser.professionalRqe ?? '',
                },
                { keepDirtyValues: false, keepErrors: false },
            );
            addToast({
                variant: 'success',
                title: 'Dados profissionais atualizados',
                description:
                    'Seu registro será preenchido automaticamente na emissão de documentos.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar',
                description: getApiErrorMessage(error, 'Verifique os campos e tente novamente.'),
            });
        }
    };

    return (
        <section
            role="tabpanel"
            id="profile-panel-professional"
            aria-labelledby="profile-tab-professional"
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
        >
            <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Registro em Conselho Profissional
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                    Informe seu conselho de classe, estado de atuação e número de registro. Esses
                    dados são resgatados automaticamente nos atestados, receitas e declarações
                    emitidos no prontuário.
                </p>
            </div>

            <form onSubmit={handleSubmit(submitPayload)} noValidate className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                        id="prof-council-type"
                        label="Conselho profissional"
                        error={errors.professionalCouncilType?.message}
                        {...register('professionalCouncilType')}
                    >
                        <option value="">Não informado</option>
                        {HEALTH_COUNCILS.map((council) => (
                            <option key={council.code} value={council.code}>
                                {council.code} — {council.name}
                            </option>
                        ))}
                    </Select>

                    <Select
                        id="prof-council-state"
                        label="Estado de atuação (UF)"
                        error={errors.professionalCouncilState?.message}
                        {...register('professionalCouncilState')}
                    >
                        <option value="">Selecione a UF</option>
                        {BRAZILIAN_UFS.map((uf) => (
                            <option key={uf} value={uf}>
                                {uf}
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        id="prof-council-number"
                        label="Número de registro no conselho"
                        placeholder="Ex.: 123456"
                        helperText="Informe apenas o número de inscrição (sem sigla ou UF)."
                        error={errors.professionalCouncilNumber?.message}
                        {...register('professionalCouncilNumber')}
                    />
                    <Input
                        id="prof-rqe"
                        label="Número de RQE"
                        placeholder="Ex.: 45678"
                        helperText="Opcional. Registro de Qualificação de Especialista."
                        error={errors.professionalRqe?.message}
                        {...register('professionalRqe')}
                    />
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pré-visualização nos documentos e PDFs</span>
                    </div>
                    <div className="mt-2.5 text-sm">
                        <p className="font-semibold text-slate-900 dark:text-white">
                            {displayName}
                        </p>
                        <p className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            {previewStamp ?? 'Nenhum registro profissional configurado'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={!hasAnySavedOrTyped || updateProfileMutation.isPending}
                        onClick={() =>
                            void submitPayload({
                                professionalCouncilType: '',
                                professionalCouncilState: '',
                                professionalCouncilNumber: '',
                                professionalRqe: '',
                            })
                        }
                    >
                        Limpar dados
                    </Button>

                    <div className="flex items-center gap-3">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={!isDirty || updateProfileMutation.isPending}
                            onClick={() =>
                                reset(serverValues, { keepDirtyValues: false, keepErrors: false })
                            }
                        >
                            Restaurar
                        </Button>
                        <Button
                            type="submit"
                            disabled={!isDirty}
                            loading={updateProfileMutation.isPending}
                        >
                            Salvar alterações
                        </Button>
                    </div>
                </div>
            </form>
        </section>
    );
}
