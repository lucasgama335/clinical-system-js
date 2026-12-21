import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { DoorOpen, Link2, Loader2, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import {
    useCreateServiceLocation,
    useDeleteServiceLocation,
    useServiceLocations,
    useServiceLocationUserOptions,
    useSetServiceLocationUserLink,
    useUpdateServiceLocation,
} from '../api/queuePanelApi';
import type {
    ApiServiceLocation,
    SaveServiceLocationPayload,
    ServiceLocationKind,
    ServiceLocationLinkedUser,
    ServiceLocationUserOption,
} from '../types';
import { SERVICE_LOCATION_KIND_LABELS } from '../utils/queuePanelUtils';

interface LocationFormState {
    name: string;
    code: string;
    kind: ServiceLocationKind;
    displayOrder: string;
    isActive: boolean;
}

const EMPTY_FORM: LocationFormState = {
    name: '',
    code: '',
    kind: 'office',
    displayOrder: '0',
    isActive: true,
};

function formFromLocation(location: ApiServiceLocation): LocationFormState {
    return {
        name: location.name,
        code: location.code ?? '',
        kind: location.kind,
        displayOrder: String(location.displayOrder),
        isActive: location.isActive,
    };
}

export function ServiceLocationsTab() {
    const addToast = useAppStore((s) => s.addToast);
    const {
        data: locations = [],
        isLoading,
        isError,
        error,
        refetch,
    } = useServiceLocations(undefined, true);
    const createMutation = useCreateServiceLocation();
    const updateMutation = useUpdateServiceLocation();
    const deleteMutation = useDeleteServiceLocation();
    const setUserLinkMutation = useSetServiceLocationUserLink();

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<ApiServiceLocation | null>(null);
    const [form, setForm] = useState<LocationFormState>(EMPTY_FORM);
    const [deleteTarget, setDeleteTarget] = useState<ApiServiceLocation | null>(null);
    const [linkTarget, setLinkTarget] = useState<ApiServiceLocation | null>(null);
    const [linkSearch, setLinkSearch] = useState('');
    const [linkingUserId, setLinkingUserId] = useState<string | null>(null);
    const [unlinkingUserId, setUnlinkingUserId] = useState<string | null>(null);

    const {
        data: userOptions = [],
        isLoading: isLoadingUserOptions,
        isError: isUserOptionsError,
        error: userOptionsError,
        refetch: refetchUserOptions,
    } = useServiceLocationUserOptions(linkTarget !== null);

    const openCreate = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setFormOpen(true);
    };

    const openEdit = (location: ApiServiceLocation) => {
        setEditing(location);
        setForm(formFromLocation(location));
        setFormOpen(true);
    };

    const handleSave = async () => {
        const name = form.name.trim();
        if (name.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres.',
            });
            return;
        }
        const displayOrderParsed = Number(form.displayOrder);
        const payload: SaveServiceLocationPayload = {
            name,
            code: form.code.trim() ? form.code.trim().toUpperCase() : null,
            kind: form.kind,
            isActive: form.isActive,
            displayOrder: Number.isFinite(displayOrderParsed)
                ? Math.max(0, Math.min(9999, Math.floor(displayOrderParsed)))
                : 0,
        };
        try {
            if (editing) {
                await updateMutation.mutateAsync({ id: editing.id, payload });
                addToast({
                    variant: 'success',
                    title: 'Local atualizado',
                    description: `${name} foi salvo.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Local cadastrado',
                    description: `${name} foi adicionado.`,
                });
            }
            setFormOpen(false);
            setEditing(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o local',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return;
        const target = deleteTarget;
        try {
            await deleteMutation.mutateAsync(target.id);
            addToast({
                variant: 'success',
                title: 'Local excluído',
                description: `${target.name} foi removido.`,
            });
            setDeleteTarget(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o local',
                description: getApiErrorMessage(err),
            });
        }
    };

    const isSaving = createMutation.isPending || updateMutation.isPending;
    const isLinkingUser = setUserLinkMutation.isPending;
    const normalizedLinkSearch = linkSearch.trim().toLowerCase();
    const filteredUserOptions = normalizedLinkSearch
        ? userOptions.filter(
              (user) =>
                  user.name.toLowerCase().includes(normalizedLinkSearch) ||
                  user.email.toLowerCase().includes(normalizedLinkSearch),
          )
        : userOptions;

    const openLinkModal = (location: ApiServiceLocation) => {
        setLinkTarget(location);
        setLinkSearch('');
    };
    const closeLinkModal = () => {
        if (isLinkingUser) return;
        setLinkTarget(null);
        setLinkSearch('');
    };
    const handleLinkUser = async (user: ServiceLocationUserOption) => {
        if (!linkTarget || isLinkingUser) return;
        const targetLocation = linkTarget;
        setLinkingUserId(user.id);
        try {
            await setUserLinkMutation.mutateAsync({
                userId: user.id,
                locationId: targetLocation.id,
            });
            addToast({
                variant: 'success',
                title: 'Usuário vinculado',
                description: `${user.name} agora usa ${targetLocation.name} como preferência primária.`,
            });
            setLinkTarget(null);
            setLinkSearch('');
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível vincular o usuário',
                description: getApiErrorMessage(err),
            });
        } finally {
            setLinkingUserId(null);
        }
    };
    const handleUnlinkUser = async (
        location: ApiServiceLocation,
        user: ServiceLocationLinkedUser,
    ) => {
        if (isLinkingUser) return;
        setUnlinkingUserId(user.id);
        try {
            await setUserLinkMutation.mutateAsync({ userId: user.id, locationId: null });
            addToast({
                variant: 'info',
                title: 'Vínculo removido',
                description: `${user.name} não está mais vinculado a ${location.name}.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível remover o vínculo',
                description: getApiErrorMessage(err),
            });
        } finally {
            setUnlinkingUserId(null);
        }
    };

    if (isLoading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Carregando salas e guichês...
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
                            Salas, consultórios e guichês ({locations.length})
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Locais físicos usados para chamar pacientes na TV. A ordem de exibição é
                            definida pelo campo Ordem.
                        </p>
                    </div>
                    <Button
                        size="sm"
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        onClick={openCreate}
                    >
                        Novo local
                    </Button>
                </div>

                {locations.length === 0 ? (
                    <div className="mt-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <DoorOpen className="h-6 w-6 text-slate-400" aria-hidden="true" />
                        <p>
                            Nenhuma sala ou guichê cadastrado. Cadastre o primeiro local para
                            começar a chamar senhas.
                        </p>
                    </div>
                ) : (
                    <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {locations.map((location) => (
                            <li
                                key={location.id}
                                className={cn(
                                    'rounded-xl border p-3.5 transition-colors',
                                    location.isActive
                                        ? 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                                        : 'border-slate-200/70 bg-slate-100/60 opacity-70 dark:border-slate-800 dark:bg-slate-950/20',
                                )}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                                            {location.name}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                            {SERVICE_LOCATION_KIND_LABELS[location.kind]}
                                            {location.code ? ` · ${location.code}` : ''}
                                        </p>
                                    </div>
                                    <span
                                        className={cn(
                                            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                            location.isActive
                                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                        )}
                                    >
                                        {location.isActive ? 'Ativo' : 'Inativo'}
                                    </span>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span>
                                        Ordem:{' '}
                                        <strong className="font-mono">
                                            {location.displayOrder}
                                        </strong>
                                        {location.departmentName
                                            ? ` · ${location.departmentName}`
                                            : ''}
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            aria-label={`Editar ${location.name}`}
                                            title="Editar"
                                            onClick={() => openEdit(location)}
                                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                        >
                                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            aria-label={`Excluir ${location.name}`}
                                            title="Excluir"
                                            onClick={() => setDeleteTarget(location)}
                                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <div className="mt-2.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                            <Users className="h-3 w-3" aria-hidden="true" />
                                            Usuários vinculados ({location.linkedUsers.length})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => openLinkModal(location)}
                                            disabled={!location.isActive}
                                            title={
                                                !location.isActive
                                                    ? 'Ative o local para vincular usuários'
                                                    : 'Vincular usuário a este local'
                                            }
                                            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-300 dark:hover:bg-brand-500/15"
                                        >
                                            <UserPlus className="h-3 w-3" aria-hidden="true" />
                                            <span>Vincular</span>
                                        </button>
                                    </div>
                                    {location.linkedUsers.length === 0 ? (
                                        <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                                            Nenhum usuário vinculado.
                                        </p>
                                    ) : (
                                        <ul className="mt-1.5 flex flex-wrap gap-1.5">
                                            {location.linkedUsers.map((user) => (
                                                <li key={user.id} className="max-w-full">
                                                    <span
                                                        title={user.email}
                                                        className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                                    >
                                                        <Link2
                                                            className="h-3 w-3 shrink-0 text-slate-400"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="max-w-40 truncate">
                                                            {user.name}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            aria-label={`Desvincular ${user.name} de ${location.name}`}
                                                            title="Desvincular usuário"
                                                            disabled={isLinkingUser}
                                                            onClick={() =>
                                                                void handleUnlinkUser(
                                                                    location,
                                                                    user,
                                                                )
                                                            }
                                                            className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-wait disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                                                        >
                                                            {unlinkingUserId === user.id ? (
                                                                <Loader2
                                                                    className="h-2.5 w-2.5 animate-spin"
                                                                    aria-hidden="true"
                                                                />
                                                            ) : (
                                                                <X
                                                                    className="h-2.5 w-2.5"
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                        </button>
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <Modal
                open={formOpen}
                onClose={() => {
                    if (!isSaving) setFormOpen(false);
                }}
                title={editing ? 'Editar sala/guichê' : 'Nova sala/guichê'}
                size="md"
                dismissible={!isSaving}
            >
                <div className="space-y-4">
                    <Input
                        id="service-location-name"
                        label="Nome"
                        requiredMark
                        placeholder="Ex.: Consultório 03, Guichê 01"
                        maxLength={100}
                        value={form.name}
                        onChange={(event) =>
                            setForm((prev) => ({ ...prev, name: event.target.value }))
                        }
                    />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Input
                            id="service-location-code"
                            label="Código (opcional)"
                            placeholder="Ex.: CONS-03"
                            maxLength={30}
                            value={form.code}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, code: event.target.value }))
                            }
                        />
                        <Select
                            id="service-location-kind"
                            label="Tipo"
                            value={form.kind}
                            onChange={(event) =>
                                setForm((prev) => ({
                                    ...prev,
                                    kind: event.target.value as ServiceLocationKind,
                                }))
                            }
                        >
                            {Object.entries(SERVICE_LOCATION_KIND_LABELS).map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
                        <Input
                            id="service-location-order"
                            label="Ordem de exibição"
                            type="number"
                            min={0}
                            max={9999}
                            value={form.displayOrder}
                            onChange={(event) =>
                                setForm((prev) => ({ ...prev, displayOrder: event.target.value }))
                            }
                        />
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Local ativo
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Inativos não podem ser chamados.
                                </p>
                            </div>
                            <Switch
                                checked={form.isActive}
                                onChange={(checked) =>
                                    setForm((prev) => ({ ...prev, isActive: checked }))
                                }
                                ariaLabel="Local ativo"
                            />
                        </div>
                    </div>
                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                        <Button
                            variant="secondary"
                            disabled={isSaving}
                            onClick={() => setFormOpen(false)}
                        >
                            Cancelar
                        </Button>
                        <Button loading={isSaving} onClick={() => void handleSave()}>
                            {editing ? 'Salvar alterações' : 'Cadastrar local'}
                        </Button>
                    </div>
                </div>
            </Modal>

            <Modal
                open={linkTarget !== null}
                onClose={closeLinkModal}
                title={linkTarget ? `Vincular usuário · ${linkTarget.name}` : 'Vincular usuário'}
                description="O usuário vinculado usará esta sala/guichê como preferência primária nos filtros de atendimento. Se já estiver vinculado a outro local, o vínculo será movido para este."
                size="lg"
                dismissible={!isLinkingUser}
            >
                <div className="space-y-4">
                    <Input
                        id="service-location-user-search"
                        label="Buscar usuário"
                        placeholder="Nome ou e-mail..."
                        maxLength={100}
                        value={linkSearch}
                        onChange={(event) => setLinkSearch(event.target.value)}
                    />
                    {isLoadingUserOptions ? (
                        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 py-8 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando usuários...</span>
                        </div>
                    ) : isUserOptionsError ? (
                        <div className="flex flex-col items-center gap-2 rounded-xl border border-red-200 bg-red-50/60 py-6 text-center text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                            <p>{getApiErrorMessage(userOptionsError)}</p>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void refetchUserOptions()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    ) : filteredUserOptions.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            {userOptions.length === 0
                                ? 'Nenhum usuário ativo disponível para vinculação.'
                                : 'Nenhum usuário encontrado para a busca informada.'}
                        </p>
                    ) : (
                        <ul className="sidebar-scroll max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                            {filteredUserOptions.map((user) => {
                                const linkedHere =
                                    linkTarget !== null && user.linkedLocationId === linkTarget.id;
                                const linkedElsewhere =
                                    Boolean(user.linkedLocationId) && !linkedHere;
                                return (
                                    <li
                                        key={user.id}
                                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                                {user.name}
                                            </p>
                                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                {user.email}
                                            </p>
                                            {linkedHere ? (
                                                <p className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                                    Já vinculado a este local
                                                </p>
                                            ) : linkedElsewhere ? (
                                                <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                                                    Vinculado atualmente a{' '}
                                                    {user.linkedLocationName ?? 'outro local'}
                                                </p>
                                            ) : null}
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={linkedHere ? 'secondary' : 'primary'}
                                            loading={linkingUserId === user.id}
                                            disabled={
                                                linkedHere ||
                                                (isLinkingUser && linkingUserId !== user.id)
                                            }
                                            onClick={() => void handleLinkUser(user)}
                                        >
                                            {linkedHere
                                                ? 'Vinculado'
                                                : linkedElsewhere
                                                  ? 'Mover para cá'
                                                  : 'Vincular'}
                                        </Button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={isLinkingUser}
                            onClick={closeLinkModal}
                        >
                            Fechar
                        </Button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDeleteConfirm}
                title="Excluir sala/guichê?"
                description={
                    deleteTarget
                        ? `"${deleteTarget.name}" será removido. Senhas já emitidas mantêm o nome do local no histórico.`
                        : undefined
                }
                confirmLabel="Excluir"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
