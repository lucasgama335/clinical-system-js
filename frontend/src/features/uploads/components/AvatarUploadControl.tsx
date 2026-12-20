import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, Camera, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { getUploadErrorMessage, resolveAvatarObjectUrl, uploadAvatarFile } from '../api/uploadsApi';
import {
    AVATAR_ACCEPT_ATTRIBUTE,
    AVATAR_MAX_SIZE_LABEL,
    type UploadPurpose,
} from '../constants/uploadConstants';
import { validateAvatarFile } from '../utils/validateAvatarFile';

export interface AvatarUploadControlProps {
    name: string;
    avatarUrl: string | null | undefined;
    purpose: UploadPurpose;
    size?: 'md' | 'lg' | 'xl';
    variant?: 'default' | 'compact' | 'minimal';
    disabled?: boolean;
    onUploadComplete: (uploadId: string) => Promise<string | null | void>;
    onRemoveAvatar: () => Promise<void>;
    children?: ReactNode;
    className?: string;
}

export function AvatarUploadControl({
    name,
    avatarUrl,
    purpose,
    size = 'xl',
    variant = 'default',
    disabled = false,
    onUploadComplete,
    onRemoveAvatar,
    children,
    className,
}: AvatarUploadControlProps) {
    const addToast = useAppStore((s) => s.addToast);
    const inputRef = useRef<HTMLInputElement>(null);
    const previewUrlRef = useRef<string | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const isMountedRef = useRef(true);

    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isRemoving, setIsRemoving] = useState(false);
    const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
    const [inlineError, setInlineError] = useState<string | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            abortControllerRef.current?.abort();
            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
                previewUrlRef.current = null;
            }
        };
    }, []);

    const clearPreview = () => {
        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = null;
        }
        setPreviewUrl(null);
    };

    const hasAvatar = Boolean(avatarUrl?.trim());
    const isBusy = isUploading || isRemoving;
    const isDisabled = disabled || isBusy;
    const displayedSrc = previewUrl ?? avatarUrl ?? null;

    const triggerFilePicker = () => {
        if (isDisabled) return;
        inputRef.current?.click();
    };

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setInlineError(null);

        const validation = validateAvatarFile(file);
        if (!validation.ok) {
            setInlineError(validation.message);
            addToast({
                variant: 'error',
                title: 'Imagem inválida',
                description: validation.message,
            });
            return;
        }

        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
        }
        const localPreview = URL.createObjectURL(file);
        previewUrlRef.current = localPreview;
        setPreviewUrl(localPreview);
        setIsUploading(true);

        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
            const uploaded = await uploadAvatarFile({
                file,
                purpose,
                signal: controller.signal,
            });

            if (!isMountedRef.current) return;

            const nextAvatarUrl = await onUploadComplete(uploaded.id);
            if (!isMountedRef.current) return;

            if (typeof nextAvatarUrl === 'string' && nextAvatarUrl.trim().length > 0) {
                await resolveAvatarObjectUrl(nextAvatarUrl);
            }

            if (!isMountedRef.current) return;
            clearPreview();
            addToast({
                variant: 'success',
                title: 'Foto atualizada',
                description: `A foto de ${name} foi salva com sucesso.`,
            });
        } catch (error) {
            if (!isMountedRef.current || controller.signal.aborted) {
                return;
            }
            clearPreview();
            const message = getUploadErrorMessage(error);
            setInlineError(message);
            addToast({
                variant: 'error',
                title: 'Falha ao enviar foto',
                description: message,
            });
        } finally {
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
            }
            if (isMountedRef.current) {
                setIsUploading(false);
            }
        }
    };

    const handleConfirmRemove = async () => {
        setInlineError(null);
        setIsRemoving(true);
        try {
            await onRemoveAvatar();
            if (!isMountedRef.current) return;
            setConfirmRemoveOpen(false);
            addToast({
                variant: 'info',
                title: 'Foto removida',
                description: `A foto de ${name} foi removida. As iniciais voltaram a ser exibidas.`,
            });
        } catch (error) {
            if (!isMountedRef.current) return;
            const message = getApiErrorMessage(
                error,
                'Não foi possível remover a foto. Tente novamente.',
            );
            setInlineError(message);
            addToast({
                variant: 'error',
                title: 'Falha ao remover foto',
                description: message,
            });
        } finally {
            if (isMountedRef.current) {
                setIsRemoving(false);
            }
        }
    };

    const overlayBtnSize = size === 'xl' ? 'h-7 w-7' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
    const overlayIconSize = size === 'md' ? 'h-3 w-3' : 'h-3.5 w-3.5';

    const avatarWithOverlay = (
        <div className="relative inline-flex shrink-0">
            <Avatar name={name} src={displayedSrc} size={size} />
            {isBusy && (
                <div
                    role="status"
                    aria-live="polite"
                    className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-950/50 text-white"
                >
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span className="sr-only">
                        {isUploading ? 'Enviando foto...' : 'Removendo foto...'}
                    </span>
                </div>
            )}
            <button
                type="button"
                disabled={isDisabled}
                onClick={triggerFilePicker}
                title={hasAvatar ? 'Alterar foto' : 'Adicionar foto'}
                aria-label={hasAvatar ? `Alterar foto de ${name}` : `Adicionar foto de ${name}`}
                className={cn(
                    'absolute -right-0.5 -bottom-0.5 inline-flex items-center justify-center rounded-full border-2 border-white bg-brand-700 text-brand-fg shadow-xs transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-900 dark:bg-brand-600 dark:hover:bg-brand-500 cursor-pointer',
                    overlayBtnSize,
                )}
            >
                <Camera className={overlayIconSize} aria-hidden="true" />
            </button>
            {variant === 'minimal' && hasAvatar && !disabled && (
                <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRemoveOpen(true)}
                    title="Remover foto"
                    aria-label={`Remover foto de ${name}`}
                    className={cn(
                        'absolute -left-0.5 -bottom-0.5 inline-flex items-center justify-center rounded-full border-2 border-white bg-white text-red-600 shadow-xs transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-900 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer',
                        overlayBtnSize,
                    )}
                >
                    <Trash2 className={overlayIconSize} aria-hidden="true" />
                </button>
            )}
        </div>
    );

    const hiddenFileInput = (
        <input
            ref={inputRef}
            type="file"
            accept={AVATAR_ACCEPT_ATTRIBUTE}
            disabled={isDisabled}
            onChange={(event) => void handleFileChange(event)}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
        />
    );

    const errorAlert = inlineError ? (
        <p
            role="alert"
            className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
        >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{inlineError}</span>
        </p>
    ) : null;

    return (
        <>
            {hiddenFileInput}
            {variant === 'minimal' ? (
                <div className={cn('inline-flex flex-col items-start gap-1.5', className)}>
                    {avatarWithOverlay}
                    {errorAlert}
                </div>
            ) : variant === 'compact' ? (
                <div className={cn('space-y-2.5', className)}>
                    <div className="flex items-center gap-3.5 min-w-0">
                        {avatarWithOverlay}
                        {children && <div className="min-w-0 flex-1">{children}</div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={isUploading}
                            disabled={disabled || isRemoving}
                            onClick={triggerFilePicker}
                            leftIcon={<Camera className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            {hasAvatar ? 'Alterar foto' : 'Enviar foto'}
                        </Button>
                        {hasAvatar && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                loading={isRemoving}
                                disabled={disabled || isUploading}
                                onClick={() => setConfirmRemoveOpen(true)}
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Remover
                            </Button>
                        )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        JPEG, PNG ou WebP até {AVATAR_MAX_SIZE_LABEL}.
                    </p>
                    {errorAlert}
                </div>
            ) : (
                <div className={cn('w-full space-y-3', className)}>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4 min-w-0">
                            {avatarWithOverlay}
                            {children && <div className="min-w-0 flex-1">{children}</div>}
                        </div>
                        <div className="flex flex-col gap-1.5 sm:items-end shrink-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    loading={isUploading}
                                    disabled={disabled || isRemoving}
                                    onClick={triggerFilePicker}
                                    leftIcon={<Camera className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    {hasAvatar ? 'Alterar foto' : 'Enviar foto'}
                                </Button>
                                {hasAvatar && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        loading={isRemoving}
                                        disabled={disabled || isUploading}
                                        onClick={() => setConfirmRemoveOpen(true)}
                                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                        leftIcon={
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                    >
                                        Remover
                                    </Button>
                                )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                JPEG, PNG ou WebP até {AVATAR_MAX_SIZE_LABEL}.
                            </p>
                        </div>
                    </div>
                    {errorAlert}
                </div>
            )}

            <ConfirmDialog
                open={confirmRemoveOpen}
                onClose={() => setConfirmRemoveOpen(false)}
                onConfirm={handleConfirmRemove}
                title="Remover foto?"
                description={`Deseja remover a foto atual de ${name}? As iniciais continuarão sendo exibidas no sistema.`}
                confirmLabel="Remover foto"
                cancelLabel="Cancelar"
                variant="danger"
                loading={isRemoving}
            />
        </>
    );
}
