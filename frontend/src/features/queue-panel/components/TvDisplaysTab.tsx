import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Cpu, Link2, MonitorPlay, Pencil, Plus, Trash2, Unlink } from 'lucide-react';
import { useState } from 'react';
import {
    useCreateTvDisplay,
    useDeleteTvDisplay,
    usePairTvDisplay,
    useRevokeTvDisplayDevice,
    useServiceLocations,
    useTvDisplayDevices,
    useTvDisplays,
    useUpdateTvDisplay,
} from '../api/queuePanelApi';
import type {
    ApiTvDisplay,
    ApiTvDisplayDevice,
    SaveTvDisplayPayload,
    TvPatientDisplayMode,
    TvTheme,
} from '../types';
import {
    formatClinicDateTime,
    TV_PATIENT_DISPLAY_MODE_HINTS,
    TV_PATIENT_DISPLAY_MODE_LABELS,
} from '../utils/queuePanelUtils';

interface DisplayFormState {
    name: string;
    description: string;
    patientDisplayMode: TvPatientDisplayMode;
    theme: TvTheme;
    footerMessage: string;
    showProfessionalName: boolean;
    showUpcomingQueue: boolean;
    soundEnabled: boolean;
    ttsEnabled: boolean;
    isActive: boolean;
    departmentIds: string[];
    locationIds: string[];
}

const EMPTY_FORM: DisplayFormState = {
    name: '',
    description: '',
    patientDisplayMode: 'ticket_only',
    theme: 'dark',
    footerMessage: '',
    showProfessionalName: false,
    showUpcomingQueue: true,
    soundEnabled: true,
    ttsEnabled: false,
    isActive: true,
    departmentIds: [],
    locationIds: [],
};

function formFromDisplay(display: ApiTvDisplay): DisplayFormState {
    return {
        name: display.name,
        description: display.description ?? '',
        patientDisplayMode: display.patientDisplayMode,
        theme: display.theme,
        footerMessage: display.footerMessage ?? '',
        showProfessionalName: display.showProfessionalName,
        showUpcomingQueue: display.showUpcomingQueue,
        soundEnabled: display.soundEnabled,
        ttsEnabled: display.ttsEnabled,
        isActive: display.isActive,
        departmentIds: display.departmentIds,
        locationIds: display.locationIds,
    };
}

function ToggleRow({
    title,
    description,
    checked,
    onChange,
    ariaLabel,
}: {
    title: string;
    description: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    ariaLabel: string;
}) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
            <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{description}</p>
            </div>
            <Switch checked={checked} onChange={onChange} ariaLabel={ariaLabel} />
        </div>
    );
}

export function TvDisplaysTab({ initialPairCode }: { initialPairCode?: string | null }) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canListDepartments = can(PERMISSIONS.DEPARTMENTS_SHOW);

    const { data: displays = [], isLoading, isError, error, refetch } = useTvDisplays(true);
    const { data: locations = [] } = useServiceLocations(false, true);
    const { data: departments = [] } = useDepartmentOptions('', canListDepartments);

    const createMutation = useCreateTvDisplay();
    const updateMutation = useUpdateTvDisplay();
    const deleteMutation = useDeleteTvDisplay();
    const pairMutation = usePairTvDisplay();
    const revokeMutation = useRevokeTvDisplayDevice();

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<ApiTvDisplay | null>(null);
    const [form, setForm] = useState<DisplayFormState>(EMPTY_FORM);
    const [deleteTarget, setDeleteTarget] = useState<ApiTvDisplay | null>(null);

    const [pairState, setPairState] = useState<{
        displayId: string;
        code: string;
        label: string;
    } | null>(null);
    const [pendingAutoPairCode, setPendingAutoPairCode] = useState<string | null>(
        initialPairCode ?? null,
    );

    const autoPairOpen = pairState === null && pendingAutoPairCode !== null && displays.length > 0;
    const pairOpen = pairState !== null || autoPairOpen;
    const pairDisplayId = pairState?.displayId ?? displays[0]?.id ?? '';
    const pairCode = pairState?.code ?? pendingAutoPairCode ?? '';
    const pairLabel = pairState?.label ?? '';

    const [devicesDisplay, setDevicesDisplay] = useState<ApiTvDisplay | null>(null);
    const [revokeTarget, setRevokeTarget] = useState<ApiTvDisplayDevice | null>(null);

    const {
        data: devices = [],
        isLoading: isLoadingDevices,
        isError: isDevicesError,
        error: devicesError,
    } = useTvDisplayDevices(devicesDisplay?.id ?? null, Boolean(devicesDisplay));

    const closePairModal = () => {
        setPairState(null);
        setPendingAutoPairCode(null);
    };
    const updatePairField = (
        patch: Partial<{ displayId: string; code: string; label: string }>,
    ) => {
        setPairState((prev) => ({
            displayId: prev?.displayId ?? pairDisplayId,
            code: prev?.code ?? pairCode,
            label: prev?.label ?? pairLabel,
            ...patch,
        }));
    };

    const openCreate = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setFormOpen(true);
    };
    const openEdit = (display: ApiTvDisplay) => {
        setEditing(display);
        setForm(formFromDisplay(display));
        setFormOpen(true);
    };
    const openPair = (displayId?: string, code?: string) => {
        setPendingAutoPairCode(null);
        setPairState({
            displayId: displayId ?? displays[0]?.id ?? '',
            code: code ?? initialPairCode ?? '',
            label: '',
        });
    };

    const toggleArrayValue = (values: string[], id: string): string[] =>
        values.includes(id) ? values.filter((item) => item !== id) : [...values, id];

    const handleSaveDisplay = async () => {
        const name = form.name.trim();
        if (name.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres.',
            });
            return;
        }
        const payload: SaveTvDisplayPayload = {
            name,
            description: form.description.trim() || null,
            patientDisplayMode: form.patientDisplayMode,
            theme: form.theme,
            footerMessage: form.footerMessage.trim() || null,
            showProfessionalName: form.showProfessionalName,
            showUpcomingQueue: form.showUpcomingQueue,
            soundEnabled: form.soundEnabled,
            ttsEnabled: form.ttsEnabled,
            isActive: form.isActive,
            departmentIds: form.departmentIds,
            locationIds: form.locationIds,
        };
        try {
            if (editing) {
                await updateMutation.mutateAsync({ id: editing.id, payload });
                addToast({
                    variant: 'success',
                    title: 'Painel atualizado',
                    description: `${name} foi salvo.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Painel cadastrado',
                    description: `${name} foi criado.`,
                });
            }
            setFormOpen(false);
            setEditing(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o painel',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleDeleteDisplay = async () => {
        if (!deleteTarget) return;
        const target = deleteTarget;
        try {
            await deleteMutation.mutateAsync(target.id);
            addToast({
                variant: 'info',
                title: 'Painel excluído',
                description: `${target.name} foi removido e as TVs pareadas serão desconectadas.`,
            });
            setDeleteTarget(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o painel',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handlePair = async () => {
        if (!pairDisplayId) {
            addToast({
                variant: 'error',
                title: 'Selecione um painel',
                description: 'Escolha o painel que a TV exibirá.',
            });
            return;
        }
        const digits = pairCode.replace(/\D/g, '');
        if (digits.length !== 6) {
            addToast({
                variant: 'error',
                title: 'Código inválido',
                description: 'Informe os 6 dígitos exibidos na tela da TV.',
            });
            return;
        }
        try {
            await pairMutation.mutateAsync({
                displayId: pairDisplayId,
                code: `${digits.slice(0, 3)}-${digits.slice(3)}`,
                label: pairLabel.trim() || null,
            });
            addToast({
                variant: 'success',
                title: 'TV pareada',
                description: 'A tela deve conectar automaticamente ao painel selecionado.',
            });
            closePairModal();
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível parear a TV',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleRevokeDevice = async () => {
        if (!revokeTarget || !devicesDisplay) return;
        const target = revokeTarget;
        const displayId = devicesDisplay.id;
        try {
            await revokeMutation.mutateAsync({ displayId, deviceId: target.id });
            addToast({
                variant: 'info',
                title: 'Dispositivo revogado',
                description: 'A TV perderá o acesso ao painel imediatamente.',
            });
            setRevokeTarget(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível revogar o dispositivo',
                description: getApiErrorMessage(err),
            });
        }
    };

    const isSaving = createMutation.isPending || updateMutation.isPending;

    if (isLoading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Carregando painéis de TV...
            </div>
        );
    }
    if (isError) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-red-50/60 py-10 text-center text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <p>{getApiErrorMessage(error)}</p>
                <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                            Painéis de TV ({displays.length})
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Configurações de privacidade (LGPD), áudio, tema e filtros de cada TV.
                            Para abrir uma TV, acesse{' '}
                            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                                /painel
                            </code>{' '}
                            no dispositivo e aprove o código exibido.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => openPair()}
                            disabled={displays.length === 0}
                        >
                            Parear nova TV
                        </Button>
                        <Button
                            size="sm"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={openCreate}
                        >
                            Novo painel
                        </Button>
                    </div>
                </div>

                {displays.length === 0 ? (
                    <div className="mt-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <MonitorPlay className="h-6 w-6 text-slate-400" aria-hidden="true" />
                        <p>Nenhum painel cadastrado. Crie um painel para exibir chamadas na TV.</p>
                    </div>
                ) : (
                    <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {displays.map((display) => (
                            <li
                                key={display.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                                                {display.name}
                                            </p>
                                            <span
                                                className={cn(
                                                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                                    display.isActive
                                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                        : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                )}
                                            >
                                                {display.isActive ? 'Ativo' : 'Inativo'}
                                            </span>
                                        </div>
                                        {display.description && (
                                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                {display.description}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                        <button
                                            type="button"
                                            title="Editar painel"
                                            aria-label={`Editar ${display.name}`}
                                            onClick={() => openEdit(display)}
                                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                        >
                                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            title="Excluir painel"
                                            aria-label={`Excluir ${display.name}`}
                                            onClick={() => setDeleteTarget(display)}
                                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                                    <div>
                                        <dt className="text-slate-400">Privacidade</dt>
                                        <dd className="font-medium">
                                            {
                                                TV_PATIENT_DISPLAY_MODE_LABELS[
                                                    display.patientDisplayMode
                                                ]
                                            }
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-400">Tema</dt>
                                        <dd className="font-medium">
                                            {display.theme === 'dark' ? 'Escuro' : 'Claro'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-400">Áudio</dt>
                                        <dd className="font-medium">
                                            {display.soundEnabled ? 'Campainha' : 'Sem campainha'}
                                            {display.ttsEnabled ? ' + voz' : ''}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-400">Dispositivos ativos</dt>
                                        <dd className="font-medium">
                                            {display.activeDevicesCount}
                                        </dd>
                                    </div>
                                    <div className="col-span-2">
                                        <dt className="text-slate-400">Filtros</dt>
                                        <dd className="font-medium">
                                            {display.departmentIds.length === 0 &&
                                            display.locationIds.length === 0
                                                ? 'Todos os departamentos e locais'
                                                : `${display.departmentIds.length} departamento(s) · ${display.locationIds.length} local(is)`}
                                        </dd>
                                    </div>
                                </dl>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        leftIcon={
                                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={() => openPair(display.id)}
                                    >
                                        Parear TV
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        leftIcon={
                                            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={() => setDevicesDisplay(display)}
                                    >
                                        Dispositivos ({display.activeDevicesCount})
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* Modal painel */}
            <Modal
                open={formOpen}
                onClose={() => {
                    if (!isSaving) setFormOpen(false);
                }}
                title={editing ? 'Editar painel de TV' : 'Novo painel de TV'}
                size="xl"
                dismissible={!isSaving}
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Input
                            id="tv-display-name"
                            label="Nome do painel"
                            requiredMark
                            placeholder="Ex.: TV Recepção Térreo"
                            maxLength={100}
                            value={form.name}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, name: event.target.value }))
                            }
                        />
                        <Input
                            id="tv-display-description"
                            label="Descrição (opcional)"
                            placeholder="Ex.: TV da entrada principal"
                            maxLength={300}
                            value={form.description}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, description: event.target.value }))
                            }
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Select
                            id="tv-display-privacy"
                            label="Exibição do paciente (LGPD)"
                            helperText={TV_PATIENT_DISPLAY_MODE_HINTS[form.patientDisplayMode]}
                            value={form.patientDisplayMode}
                            onChange={(event) =>
                                setForm((prev) => ({
                                    ...prev,
                                    patientDisplayMode: event.target.value as TvPatientDisplayMode,
                                }))
                            }
                        >
                            {Object.entries(TV_PATIENT_DISPLAY_MODE_LABELS).map(
                                ([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ),
                            )}
                        </Select>
                        <Select
                            id="tv-display-theme"
                            label="Tema visual"
                            value={form.theme}
                            onChange={(event) =>
                                setForm((prev) => ({
                                    ...prev,
                                    theme: event.target.value as TvTheme,
                                }))
                            }
                        >
                            <option value="dark">Escuro</option>
                            <option value="light">Claro</option>
                        </Select>
                    </div>

                    <Input
                        id="tv-display-footer"
                        label="Mensagem de rodapé (opcional)"
                        placeholder="Ex.: Bem-vindo à clínica · Mantenha seu documento em mãos"
                        maxLength={240}
                        value={form.footerMessage}
                        onChange={(event) =>
                            setForm((prev) => ({ ...prev, footerMessage: event.target.value }))
                        }
                    />

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <ToggleRow
                            title="Exibir profissional"
                            description="Mostra o nome do profissional na chamada."
                            checked={form.showProfessionalName}
                            onChange={(checked) =>
                                setForm((prev) => ({ ...prev, showProfessionalName: checked }))
                            }
                            ariaLabel="Exibir nome do profissional"
                        />
                        <ToggleRow
                            title="Exibir próximos da fila"
                            description="Mostra a lista de senhas aguardando na lateral."
                            checked={form.showUpcomingQueue}
                            onChange={(checked) =>
                                setForm((prev) => ({ ...prev, showUpcomingQueue: checked }))
                            }
                            ariaLabel="Exibir próximos da fila"
                        />
                        <ToggleRow
                            title="Campainha sonora"
                            description="Toca alerta sonoro sintetizado ao chamar uma senha."
                            checked={form.soundEnabled}
                            onChange={(checked) =>
                                setForm((prev) => ({ ...prev, soundEnabled: checked }))
                            }
                            ariaLabel="Campainha sonora"
                        />
                        <ToggleRow
                            title="Leitura por voz (TTS pt-BR)"
                            description="Anuncia a senha e o local por voz após a campainha."
                            checked={form.ttsEnabled}
                            onChange={(checked) =>
                                setForm((prev) => ({ ...prev, ttsEnabled: checked }))
                            }
                            ariaLabel="Leitura por voz"
                        />
                        <ToggleRow
                            title="Painel ativo"
                            description="Painéis inativos não exibem chamadas na TV."
                            checked={form.isActive}
                            onChange={(checked) =>
                                setForm((prev) => ({ ...prev, isActive: checked }))
                            }
                            ariaLabel="Painel ativo"
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                Filtrar por departamentos
                            </legend>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Nenhum marcado = exibe todos os departamentos.
                            </p>
                            {!canListDepartments ? (
                                <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">
                                    Sem permissão para listar departamentos; filtro permanece sem
                                    restrição.
                                </p>
                            ) : (departments ?? []).length === 0 ? (
                                <p className="mt-2 text-[11px] text-slate-400">
                                    Nenhum departamento disponível.
                                </p>
                            ) : (
                                <div className="mt-2 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sidebar-scroll sm:grid-cols-2">
                                    {(departments ?? []).map((department) => (
                                        <label
                                            key={department.id}
                                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={form.departmentIds.includes(department.id)}
                                                onChange={() =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        departmentIds: toggleArrayValue(
                                                            prev.departmentIds,
                                                            department.id,
                                                        ),
                                                    }))
                                                }
                                            />
                                            <span className="truncate">{department.name}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </fieldset>

                        <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                Filtrar por salas/guichês
                            </legend>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Nenhum marcado = exibe todas as salas e guichês.
                            </p>
                            {locations.length === 0 ? (
                                <p className="mt-2 text-[11px] text-slate-400">
                                    Nenhuma sala/guichê cadastrado ainda.
                                </p>
                            ) : (
                                <div className="mt-2 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sidebar-scroll sm:grid-cols-2">
                                    {locations.map((location) => (
                                        <label
                                            key={location.id}
                                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={form.locationIds.includes(location.id)}
                                                onChange={() =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        locationIds: toggleArrayValue(
                                                            prev.locationIds,
                                                            location.id,
                                                        ),
                                                    }))
                                                }
                                            />
                                            <span className="truncate">{location.name}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </fieldset>
                    </div>

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                        <Button
                            variant="secondary"
                            disabled={isSaving}
                            onClick={() => setFormOpen(false)}
                        >
                            Cancelar
                        </Button>
                        <Button loading={isSaving} onClick={() => void handleSaveDisplay()}>
                            {editing ? 'Salvar alterações' : 'Cadastrar painel'}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Modal parear */}
            <Modal
                open={pairOpen}
                onClose={() => {
                    if (!pairMutation.isPending) closePairModal();
                }}
                title="Parear nova TV"
                description="Na TV, abra a rota /painel e informe o código exibido na tela."
                size="md"
                dismissible={!pairMutation.isPending}
            >
                <div className="space-y-4">
                    <Select
                        id="tv-pair-display"
                        label="Painel de TV"
                        value={pairDisplayId}
                        onChange={(event) => updatePairField({ displayId: event.target.value })}
                    >
                        {displays.length === 0 && (
                            <option value="">Nenhum painel cadastrado</option>
                        )}
                        {displays.map((display) => (
                            <option key={display.id} value={display.id}>
                                {display.name}
                            </option>
                        ))}
                    </Select>
                    <Input
                        id="tv-pair-code"
                        label="Código exibido na TV"
                        requiredMark
                        placeholder="000-000"
                        autoComplete="off"
                        value={pairCode}
                        onChange={(event) => updatePairField({ code: event.target.value })}
                        helperText="Digite os 6 dígitos mostrados na tela de pareamento (válido por 10 minutos)."
                    />
                    <Input
                        id="tv-pair-label"
                        label="Apelido do dispositivo (opcional)"
                        placeholder="Ex.: TV Recepção Térreo"
                        maxLength={100}
                        value={pairLabel}
                        onChange={(event) => updatePairField({ label: event.target.value })}
                    />
                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                        <Button
                            variant="secondary"
                            disabled={pairMutation.isPending}
                            onClick={closePairModal}
                        >
                            Cancelar
                        </Button>
                        <Button
                            loading={pairMutation.isPending}
                            leftIcon={<Link2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => void handlePair()}
                        >
                            Aprovar pareamento
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Modal dispositivos */}
            <Modal
                open={devicesDisplay !== null}
                onClose={() => {
                    if (!revokeMutation.isPending) setDevicesDisplay(null);
                }}
                title={devicesDisplay ? `Dispositivos · ${devicesDisplay.name}` : 'Dispositivos'}
                description="TVs pareadas a este painel. Revogar desconecta o dispositivo imediatamente."
                size="lg"
                dismissible={!revokeMutation.isPending}
            >
                {isLoadingDevices ? (
                    <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                        Carregando dispositivos...
                    </p>
                ) : isDevicesError ? (
                    <p className="py-6 text-center text-sm text-red-700 dark:text-red-300">
                        {getApiErrorMessage(devicesError)}
                    </p>
                ) : devices.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        Nenhuma TV pareada a este painel ainda. Use “Parear TV” para aprovar o
                        código exibido na tela.
                    </p>
                ) : (
                    <ul className="space-y-2.5">
                        {devices.map((device) => {
                            const active = device.revokedAt === null;
                            return (
                                <li
                                    key={device.id}
                                    className={cn(
                                        'flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3',
                                        active
                                            ? 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40'
                                            : 'border-slate-200/70 bg-slate-100/50 opacity-75 dark:border-slate-800 dark:bg-slate-950/20',
                                    )}
                                >
                                    <div className="min-w-0 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {device.label ?? 'TV sem apelido'}
                                            </span>
                                            <span
                                                className={cn(
                                                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                                    active
                                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                        : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                )}
                                            >
                                                {active ? 'Ativo' : 'Revogado'}
                                            </span>
                                        </div>
                                        <p>
                                            Pareado por {device.pairedByName ?? 'usuário removido'}{' '}
                                            em {formatClinicDateTime(device.createdAt)}
                                        </p>
                                        <p>
                                            Último acesso:{' '}
                                            {device.lastSeenAt
                                                ? formatClinicDateTime(device.lastSeenAt)
                                                : 'ainda não conectou'}
                                            {device.ipAddress ? ` · IP ${device.ipAddress}` : ''}
                                        </p>
                                        {device.revokedAt && (
                                            <p className="text-red-600 dark:text-red-400">
                                                Revogado em {formatClinicDateTime(device.revokedAt)}
                                            </p>
                                        )}
                                    </div>
                                    {active && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                            leftIcon={
                                                <Unlink
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                            onClick={() => setRevokeTarget(device)}
                                        >
                                            Revogar
                                        </Button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Modal>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDeleteDisplay}
                title="Excluir painel de TV?"
                description={
                    deleteTarget
                        ? `"${deleteTarget.name}" será removido, as TVs pareadas serão desconectadas e os dispositivos revogados.`
                        : undefined
                }
                confirmLabel="Excluir painel"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />

            <ConfirmDialog
                open={revokeTarget !== null}
                onClose={() => setRevokeTarget(null)}
                onConfirm={handleRevokeDevice}
                title="Revogar dispositivo da TV?"
                description={
                    revokeTarget
                        ? `"${revokeTarget.label ?? 'TV sem apelido'}" perderá o acesso ao painel imediatamente e precisará de um novo pareamento.`
                        : undefined
                }
                confirmLabel="Revogar dispositivo"
                cancelLabel="Cancelar"
                variant="danger"
                loading={revokeMutation.isPending}
            />
        </div>
    );
}
