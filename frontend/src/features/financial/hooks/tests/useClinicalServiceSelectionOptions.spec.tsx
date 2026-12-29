import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useClinicalServiceSelectionOptions } from '../useClinicalServiceSelectionOptions';

const mocks = vi.hoisted(() => ({
    can: vi.fn(),
    useClinicalServiceOptions: vi.fn(),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: () => ({ can: mocks.can }),
}));

vi.mock('../../api/financialApi', () => ({
    useClinicalServiceOptions: mocks.useClinicalServiceOptions,
}));

describe('[UNIT TEST]: hook de opções de serviço para seleção', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.useClinicalServiceOptions.mockReturnValue({
            data: {
                services: [{ id: 'svc-1', name: 'Limpeza' }],
            },
            isLoading: false,
        });
    });

    it('envia o contexto de escopo quando o usuário não possui services:show-all', () => {
        mocks.can.mockReturnValue(false);

        const { result } = renderHook(() =>
            useClinicalServiceSelectionOptions({
                forProfessionalId: 'prof-1',
                forDepartmentId: 'dept-1',
                limit: 50,
            }),
        );

        expect(mocks.can).toHaveBeenCalledWith('services:show-all');
        expect(mocks.useClinicalServiceOptions).toHaveBeenCalledWith(
            {
                page: 1,
                limit: 50,
                forProfessionalId: 'prof-1',
                forDepartmentId: 'dept-1',
            },
            true,
        );
        expect(result.current.services).toEqual([{ id: 'svc-1', name: 'Limpeza' }]);
        expect(result.current.canSeeAllCatalogServices).toBe(false);
    });

    it('omite o escopo quando o usuário possui services:show-all', () => {
        mocks.can.mockReturnValue(true);

        const { result } = renderHook(() =>
            useClinicalServiceSelectionOptions({
                forProfessionalId: 'prof-1',
                forDepartmentId: 'dept-1',
                limit: 200,
            }),
        );

        expect(mocks.useClinicalServiceOptions).toHaveBeenCalledWith(
            { page: 1, limit: 200 },
            true,
        );
        expect(result.current.canSeeAllCatalogServices).toBe(true);
    });

    it('repassa enabled para a consulta', () => {
        mocks.can.mockReturnValue(false);

        renderHook(() =>
            useClinicalServiceSelectionOptions({
                forProfessionalId: 'prof-1',
                enabled: false,
            }),
        );

        expect(mocks.useClinicalServiceOptions).toHaveBeenCalledWith(
            {
                page: 1,
                limit: 200,
                forProfessionalId: 'prof-1',
                forDepartmentId: undefined,
            },
            false,
        );
    });
});
