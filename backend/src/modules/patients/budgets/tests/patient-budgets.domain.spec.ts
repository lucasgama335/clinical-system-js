import { PERMISSIONS } from '@/common/constants/permissions';
import { describe, expect, it } from 'vitest';
import {
    applyContractVariables,
    buildContractVariables,
    calculateAgeFromIsoDate,
    formatDentalRegionsLabel,
    isValidDentalRegionCode,
    resolveBudgetCapabilities,
} from '../patient-budgets.domain';
import type { BudgetContractSnapshotJson } from '../patient-budgets.types';

const SUBJECT = {
    createdById: 'creator',
    responsibleProfessionalId: 'responsible',
    realizanteProfessionalIds: ['realizante-a', 'realizante-b'],
};

describe('[UNIT TEST]: Orçamentos do paciente - domínio', () => {
    it('resolve capacidades por vínculo, criador, responsável, realizante e permissão mestre', () => {
        const showOnly = [PERMISSIONS.BUDGETS_SHOW];
        const manage = [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE];
        const master = [PERMISSIONS.BUDGETS_MANAGE_ALL];

        expect(resolveBudgetCapabilities(SUBJECT, 'realizante-a', showOnly)).toEqual({ canView: true, canManage: false });
        expect(resolveBudgetCapabilities(SUBJECT, 'realizante-a', manage)).toEqual({ canView: true, canManage: false });
        expect(resolveBudgetCapabilities(SUBJECT, 'responsible', showOnly)).toEqual({ canView: true, canManage: false });
        expect(resolveBudgetCapabilities(SUBJECT, 'responsible', manage)).toEqual({ canView: true, canManage: true });
        expect(resolveBudgetCapabilities(SUBJECT, 'creator', manage)).toEqual({ canView: true, canManage: true });
        expect(resolveBudgetCapabilities(SUBJECT, 'creator', showOnly)).toEqual({ canView: true, canManage: false });
        expect(resolveBudgetCapabilities(SUBJECT, 'outro-usuario', showOnly)).toEqual({ canView: false, canManage: false });
        expect(resolveBudgetCapabilities(SUBJECT, 'outro-usuario', master)).toEqual({ canView: true, canManage: true });
        expect(resolveBudgetCapabilities(SUBJECT, 'outro-usuario', [PERMISSIONS.ALL])).toEqual({ canView: true, canManage: true });
    });

    it('valida códigos FDI permanentes, decíduos e regiões especiais', () => {
        expect(isValidDentalRegionCode('tooth', '11')).toBe(true);
        expect(isValidDentalRegionCode('tooth', '48')).toBe(true);
        expect(isValidDentalRegionCode('tooth', '55')).toBe(true);
        expect(isValidDentalRegionCode('tooth', '85')).toBe(true);
        expect(isValidDentalRegionCode('tooth', '99')).toBe(false);
        expect(isValidDentalRegionCode('tooth', '19')).toBe(false);
        expect(isValidDentalRegionCode('region', 'face')).toBe(true);
        expect(isValidDentalRegionCode('region', 'arches')).toBe(true);
        expect(isValidDentalRegionCode('region', 'unknown')).toBe(false);
        expect(formatDentalRegionsLabel([
            { kind: 'tooth', code: '32', priceCents: null },
            { kind: 'region', code: 'maxilla', priceCents: null },
            { kind: 'region', code: 'face', priceCents: null },
        ])).toBe('Dente 32, Maxila, Face');
    });

    it('calcula idade civil e substitui variáveis do contrato', () => {
        expect(calculateAgeFromIsoDate('1990-01-01', new Date('2026-12-28T12:00:00Z'))).toBe(36);
        expect(calculateAgeFromIsoDate('1990-12-31', new Date('2026-12-28T12:00:00Z'))).toBe(35);
        expect(calculateAgeFromIsoDate('inválida')).toBeNull();

        const snapshot: BudgetContractSnapshotJson = {
            patient: { name: 'Maria', cpf: '12345678901', rg: '123', birthDate: '1990-01-01', age: 36, email: 'm@x.com', phone: '1199', address: 'Rua A' },
            guardian: { name: '', cpf: '', phone: '' },
            professional: { name: 'Dr. João', cpf: '98765432100', councilRegistration: 'CRO-SP 1' },
            clinic: { name: 'Clínica X', cnpj: '123', phone: '1133', address: 'Rua B' },
            budget: {
                number: 10,
                description: 'Tratamento',
                issueDate: '2026-01-01',
                dueDate: null,
                subtotalCents: 10000,
                discountCents: 1000,
                totalCents: 9000,
                treatments: [{ serviceName: 'Limpeza', professionalName: 'Dr. João', regionsLabel: '—', totalPriceCents: 10000 }],
                generatedAt: '2026-01-01T12:00:00.000Z',
            },
        };
        const variables = buildContractVariables(snapshot);
        expect(applyContractVariables('Paciente %paciente%, CPF %paciente-cpf%, total %orcamento-total%.', variables)).toContain('Maria');
        expect(applyContractVariables('%nao-existe%', variables)).toBe('%nao-existe%');
        expect(variables['orcamento-tratamentos']).toBe('Limpeza');
        expect(variables['orcamento-condicao-pagamento']).toBe(
            'Pagamento à vista, conforme condições acordadas na aprovação do orçamento',
        );
        expect(variables['data-contrato']).toBe('01/01/2026');

        const withDentalAndDueDate: BudgetContractSnapshotJson = {
            ...snapshot,
            budget: {
                ...snapshot.budget,
                dueDate: '2026-02-28',
                treatments: [
                    {
                        serviceName: 'Restauração',
                        professionalName: 'Dr. João',
                        regionsLabel: 'Dente 11, Face',
                        totalPriceCents: 20000,
                    },
                ],
            },
        };
        const variableDental = buildContractVariables(withDentalAndDueDate);
        expect(variableDental['orcamento-tratamentos']).toBe('Restauração (Dente 11, Face)');
        expect(variableDental['orcamento-condicao-pagamento']).toBe(
            'Pagamento com vencimento em 28/02/2026, conforme condições acordadas na aprovação do orçamento',
        );
    });
});
