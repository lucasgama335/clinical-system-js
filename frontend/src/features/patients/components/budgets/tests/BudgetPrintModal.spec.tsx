import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import { printPatientBudget } from '@/features/patients/utils/printPatientBudget';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BudgetPrintModal } from '../BudgetPrintModal';

vi.mock('@/features/patients/utils/printPatientBudget', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/patients/utils/printPatientBudget')>();
    return {
        ...actual,
        printPatientBudget: vi.fn(),
    };
});

const printPatientBudgetMock = vi.mocked(printPatientBudget);

const patient = {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    birthDate: '1990-05-10',
    phone: '11988887777',
    email: 'maria@example.com',
} as ApiPatient;

const budget: ApiPatientBudgetDetail = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: patient.id,
    number: 3,
    description: 'Plano de tratamento',
    issueDate: '2026-12-28',
    dueDate: null,
    notes: null,
    status: 'approved',
    responsibleProfessional: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Dr. João Silva',
        councilRegistration: 'CRO-SP 12345',
    },
    subtotalCents: 20000,
    discountCents: 0,
    totalCents: 20000,
    itemsCount: 1,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    approvedAt: '2026-12-28T12:00:00.000Z',
    approvedBy: null,
    sourceBudgetId: null,
    createdById: null,
    createdByName: null,
    createdAt: '2026-12-28T12:00:00.000Z',
    updatedAt: '2026-12-28T12:00:00.000Z',
    financialOrder: null,
    capabilities: { canView: true, canManage: true },
    odontogramId: null,
    hasDentalItems: false,
    dentalFollowupCount: 0,
    items: [],
    contract: null,
};

describe('[UNIT TEST]: Modal de personalização da impressão do orçamento', () => {
    beforeEach(() => {
        printPatientBudgetMock.mockReset();
        printPatientBudgetMock.mockResolvedValue(undefined);
    });

    it('permite escolher as informações e envia as opções ao imprimir', async () => {
        const onClose = vi.fn();
        render(<BudgetPrintModal open onClose={onClose} patient={patient} budget={budget} />);

        expect(screen.getByRole('heading', { name: 'Imprimir orçamento nº 3' })).toBeInTheDocument();
        const descriptionSwitch = screen.getByRole('switch', {
            name: /Exibir descrição do orçamento/,
        });
        const itemValuesSwitch = screen.getByRole('switch', {
            name: /Exibir valor de cada procedimento/,
        });
        const totalSwitch = screen.getByRole('switch', { name: /Exibir valor total/ });
        expect(descriptionSwitch).toHaveAttribute('aria-checked', 'true');
        expect(itemValuesSwitch).toHaveAttribute('aria-checked', 'true');
        expect(totalSwitch).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(totalSwitch);
        fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));

        await waitFor(() => {
            expect(printPatientBudgetMock).toHaveBeenCalledWith(patient, budget, {
                showDescription: true,
                showItemValues: true,
                showTotal: false,
            });
        });
        expect(onClose).toHaveBeenCalled();
    });
});
