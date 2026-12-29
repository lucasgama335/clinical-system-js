import { describe, expect, it } from 'vitest';
import {
    buildClinicalServiceSearchText,
    formatClinicalServiceLinks,
    formatClinicalServiceTypeLine,
} from '../serviceOptionFormat';

describe('[UNIT TEST]: formatação de opções de serviço clínico', () => {
    it('monta a linha de tipo com categoria e tipo de serviço quando houver', () => {
        expect(
            formatClinicalServiceTypeLine({
                category: 'procedure',
                serviceType: 'odontologia',
            }),
        ).toBe('Procedimento · Odontologia');
        expect(
            formatClinicalServiceTypeLine({
                category: 'consultation',
                serviceType: null,
            }),
        ).toBe('Consulta');
    });

    it('formata vínculos de profissional e departamento nos singular e plural', () => {
        expect(
            formatClinicalServiceLinks({
                professionals: [{ id: 'u1', name: 'Dra. Ana' }],
                departments: [{ id: 'd1', name: 'Odontologia' }],
            }),
        ).toBe('Profissional: Dra. Ana · Departamento: Odontologia');

        expect(
            formatClinicalServiceLinks({
                professionals: [
                    { id: 'u1', name: 'Dra. Ana' },
                    { id: 'u2', name: 'Dr. Bruno' },
                ],
                departments: [
                    { id: 'd1', name: 'Odontologia' },
                    { id: 'd2', name: 'Clínica Geral' },
                ],
            }),
        ).toBe(
            'Profissionais: Dra. Ana, Dr. Bruno · Departamentos: Odontologia, Clínica Geral',
        );
    });

    it('retorna null quando o serviço não possui vínculos', () => {
        expect(formatClinicalServiceLinks({ professionals: [], departments: [] })).toBeNull();
    });

    it('inclui os vínculos no texto de busca quando solicitado', () => {
        const service = {
            name: 'Limpeza',
            category: 'procedure' as const,
            serviceType: 'odontologia' as const,
            professionals: [{ id: 'u1', name: 'Dra. Ana' }],
            departments: [{ id: 'd1', name: 'Odontologia' }],
        };

        expect(buildClinicalServiceSearchText(service, false)).toBe(
            'Limpeza Procedimento · Odontologia',
        );
        expect(buildClinicalServiceSearchText(service, true)).toContain(
            'Profissional: Dra. Ana',
        );
    });
});
