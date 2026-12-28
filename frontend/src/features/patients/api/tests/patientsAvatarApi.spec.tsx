import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import {
    clearAvatarObjectUrlCache,
    getCachedAvatarObjectUrl,
    getOrFetchAvatarObjectUrl,
} from '@/features/uploads/utils/avatarObjectUrlCache';
import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { patientKeys } from '../patientKeys';
import { useRemovePatientAvatar, useUpdatePatientAvatar } from '../patientsApi';

const server = setupServer();

const PATIENT = {
    id: 'p1',
    avatarUploadId: null as string | null,
    avatarUrl: null as string | null,
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    rg: null as string | null,
    birthDate: '1990-05-10',
    biologicalSex: 'female' as const,
    isIncapable: false,
    phone: '11999990000',
    email: null,
    coverageType: 'particular' as const,
    insuranceName: null,
    insuranceCardNumber: null,
    insurancePlan: null,
    createdAt: '2025-01-01T10:00:00.000Z',
    updatedAt: '2025-01-02T10:00:00.000Z',
    genderIdentity: null,
    genderIdentityOther: null,
    maritalStatus: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    zipCode: null,
    street: null,
    streetNumber: null,
    neighborhood: null,
    city: null,
    state: null,
    occupation: null,
    workplace: null,
    administrativeNotes: null,
    spouseName: null,
    spouseCpf: null,
    spouseBirthDate: null,
    spousePhone: null,
    legalGuardianName: null,
    legalGuardianRelationship: null,
    legalGuardianCpf: null,
    legalGuardianBirthDate: null,
    legalGuardianPhone: null,
    createdById: null,
    updatedById: null,
};

const OLD_AVATAR_URL = '/api/uploads/patient-old/content';

function createWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { retry: false },
        },
    });

    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    return { queryClient, wrapper: Wrapper };
}

async function seedAvatarCache() {
    Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:patient-old'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
    });
    await getOrFetchAvatarObjectUrl(
        OLD_AVATAR_URL,
        async () => new Blob(['imagem'], { type: 'image/png' }),
    );
}

describe('[INTEGRATION TEST]: mutações de avatar de pacientes', () => {
    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
    });

    beforeEach(() => {
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
    });

    afterEach(() => {
        server.resetHandlers();
        clearAvatarObjectUrlCache();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
        vi.restoreAllMocks();
    });

    afterAll(() => {
        server.close();
    });

    it('atualiza o avatar do paciente e sincroniza caches dependentes', async () => {
        let requestBody: unknown = null;
        let requestPath = '';
        const updatedPatient = {
            ...PATIENT,
            avatarUploadId: 'upload-patient',
            avatarUrl: '/api/uploads/upload-patient/content',
        };
        server.use(
            http.put('*/patients/:id/avatar', async ({ request, params }) => {
                requestPath = `/${params.id}/avatar`;
                requestBody = await request.json();
                return HttpResponse.json({ patient: updatedPatient });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(patientKeys.detail('p1'), {
            ...PATIENT,
            avatarUrl: OLD_AVATAR_URL,
        });
        await seedAvatarCache();
        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

        const { result } = renderHook(() => useUpdatePatientAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync({
                id: 'p1',
                uploadId: 'upload-patient',
            });
            expect(data).toEqual(updatedPatient);
        });

        expect(requestPath).toBe('/p1/avatar');
        expect(requestBody).toEqual({ uploadId: 'upload-patient' });
        expect(queryClient.getQueryData(patientKeys.detail('p1'))).toEqual(updatedPatient);
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientKeys.timelines('p1') });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.summaries() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.details() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.waitingQueue() });
        expect(invalidateSpy).toHaveBeenCalledWith({
            queryKey: appointmentKeys.activeAttendance(),
        });
    });

    it('remove o avatar do paciente e limpa o objeto em cache', async () => {
        let method = '';
        server.use(
            http.delete('*/patients/:id/avatar', ({ request }) => {
                method = request.method;
                return HttpResponse.json({ patient: { ...PATIENT, avatarUrl: null } });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(patientKeys.detail('p1'), {
            ...PATIENT,
            avatarUploadId: 'upload-patient',
            avatarUrl: OLD_AVATAR_URL,
        });
        await seedAvatarCache();

        const { result } = renderHook(() => useRemovePatientAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync('p1');
            expect(data.avatarUrl).toBeNull();
        });

        expect(method).toBe('DELETE');
        expect(queryClient.getQueryData(patientKeys.detail('p1'))).toMatchObject({
            id: 'p1',
            avatarUploadId: null,
            avatarUrl: null,
        });
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
    });

    it('normaliza campos de avatar ausentes na resposta para null', async () => {
        const legacyPatient: Record<string, unknown> = { ...PATIENT };
        delete legacyPatient.avatarUploadId;
        delete legacyPatient.avatarUrl;
        server.use(
            http.put('*/patients/:id/avatar', () => HttpResponse.json({ patient: legacyPatient })),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useUpdatePatientAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync({ id: 'p1', uploadId: 'upload-1' });
            expect(data.avatarUploadId).toBeNull();
            expect(data.avatarUrl).toBeNull();
        });
    });

    it('rejeita resposta de avatar de paciente inválida', async () => {
        server.use(
            http.put('*/patients/:id/avatar', () => HttpResponse.json({ patient: { id: 'p1' } })),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useUpdatePatientAvatar(), { wrapper });

        await act(async () => {
            await expect(
                result.current.mutateAsync({ id: 'p1', uploadId: 'upload-1' }),
            ).rejects.toThrow();
        });
    });
});
