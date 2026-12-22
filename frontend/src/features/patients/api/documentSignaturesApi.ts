import { uploadDocumentSignatureFile } from '@/features/uploads/api/uploadsApi';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { documentSignatureResponseSchema } from '../schemas/documentSignatureSchemas';
import type { ApiDocumentSignature } from '../types';
import { patientKeys } from './patientKeys';

export type DocumentSignatureTargetKind = 'document' | 'evolution';

export interface DocumentSignatureTarget {
    patientId: string;
    kind: DocumentSignatureTargetKind;
    targetId: string;
}

function targetType(kind: DocumentSignatureTargetKind): 'patient_document' | 'clinical_evolution' {
    return kind === 'document' ? 'patient_document' : 'clinical_evolution';
}

function signaturePath(target: DocumentSignatureTarget): string {
    return target.kind === 'document'
        ? `/patients/${target.patientId}/documents/${target.targetId}/signature`
        : `/patients/${target.patientId}/evolutions/${target.targetId}/signature`;
}

function setSignatureCache(
    queryClient: ReturnType<typeof useQueryClient>,
    target: DocumentSignatureTarget,
    signature: ApiDocumentSignature | null,
) {
    queryClient.setQueryData(
        patientKeys.documentSignature(target.patientId, targetType(target.kind), target.targetId),
        signature,
    );
}

function invalidateSignatureRelatedLists(queryClient: ReturnType<typeof useQueryClient>) {
    void queryClient.invalidateQueries({ queryKey: patientKeys.documentsAll() });
    void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionsAll() });
    void queryClient.invalidateQueries({ queryKey: patientKeys.timelinesAll() });
}

export function useDocumentSignature(target: DocumentSignatureTarget | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.documentSignature(
            target?.patientId ?? '',
            target ? targetType(target.kind) : 'patient_document',
            target?.targetId ?? '',
        ),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(signaturePath(target!));
            return documentSignatureResponseSchema.parse(data).signature;
        },
        enabled:
            status === 'authenticated' &&
            Boolean(target?.patientId) &&
            Boolean(target?.targetId) &&
            enabled,
        staleTime: 10 * 1000,
        refetchInterval: (query) => {
            const signature = query.state.data;
            if (!signature) return false;
            return signature.status === 'pending' || signature.status === 'partially_signed'
                ? 15_000
                : false;
        },
        refetchOnWindowFocus: true,
    });
}

export function useRequestDocumentSignature() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            target,
            includeProfessionalSignature = false,
        }: {
            target: DocumentSignatureTarget;
            includeProfessionalSignature?: boolean;
        }) => {
            const { data } = await apiClient.post<unknown>(signaturePath(target), {
                includeProfessionalSignature,
            });
            return documentSignatureResponseSchema.parse(data).signature;
        },
        onSuccess: (signature, variables) => {
            setSignatureCache(queryClient, variables.target, signature);
            invalidateSignatureRelatedLists(queryClient);
        },
    });
}

export function useUploadSignedDocument() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ target, file }: { target: DocumentSignatureTarget; file: File }) => {
            const upload = await uploadDocumentSignatureFile(file);
            const { data } = await apiClient.post<unknown>(`${signaturePath(target)}/upload`, {
                uploadId: upload.id,
            });
            return documentSignatureResponseSchema.parse(data).signature;
        },
        onSuccess: (signature, variables) => {
            setSignatureCache(queryClient, variables.target, signature);
            invalidateSignatureRelatedLists(queryClient);
        },
    });
}

function useSignatureActionMutation(action: 'resend' | 'sync' | 'cancel') {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (target: DocumentSignatureTarget) => {
            if (action === 'cancel') {
                const { data } = await apiClient.delete<unknown>(signaturePath(target));
                return documentSignatureResponseSchema.parse(data).signature;
            }
            const { data } = await apiClient.post<unknown>(`${signaturePath(target)}/${action}`);
            return documentSignatureResponseSchema.parse(data).signature;
        },
        onSuccess: (signature, target) => {
            setSignatureCache(queryClient, target, signature);
            invalidateSignatureRelatedLists(queryClient);
        },
    });
}

export function useResendDocumentSignature() {
    return useSignatureActionMutation('resend');
}

export function useSyncDocumentSignature() {
    return useSignatureActionMutation('sync');
}

export function useCancelDocumentSignature() {
    return useSignatureActionMutation('cancel');
}
