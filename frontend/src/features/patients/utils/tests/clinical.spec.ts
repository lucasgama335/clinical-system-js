import { describe, expect, it } from 'vitest';
import {
    calculateAge,
    formatPatientAddress,
    getCurrentClinicYear,
    getGuardianRequirementReason,
    getPatientDisplayName,
    getTodayClinicIsoDate,
    isBirthdayToday,
    isPatientMinor,
    resolveHealthPlanOption,
} from '../clinical';

describe('[UNIT TEST]: utilitários clínicos do paciente', () => {
    it('obtém a data e o ano corrente no fuso da clínica', () => {
        expect(getTodayClinicIsoDate(new Date('2024-03-05T12:00:00.000Z'))).toBe('2024-03-05');
        expect(getTodayClinicIsoDate(new Date('2024-03-05T02:00:00.000Z'))).toBe('2024-03-04');
        expect(getCurrentClinicYear(new Date('2024-03-05T12:00:00.000Z'))).toBe(2024);
        expect(getCurrentClinicYear(new Date('2024-01-01T02:00:00.000Z'))).toBe(2023);
    });

    it('calcula a idade considerando mês e dia de aniversário', () => {
        expect(calculateAge('2000-03-10', new Date(2024, 2, 9))).toBe(23);
        expect(calculateAge('2000-03-10', new Date(2024, 2, 10))).toBe(24);
        expect(calculateAge('2000-03-10', new Date(2024, 1, 29))).toBe(23);
        expect(calculateAge('2000-03-10', new Date(2024, 3, 1))).toBe(24);
    });

    it('retorna nulo para datas de nascimento inválidas ou futuras', () => {
        expect(calculateAge('2000-3-10', new Date(2024, 0, 1))).toBeNull();
        expect(calculateAge('1899-12-31', new Date(2024, 0, 1))).toBeNull();
        expect(calculateAge('2000-02-30', new Date(2024, 0, 1))).toBeNull();
        expect(calculateAge('2030-01-01', new Date(2024, 0, 1))).toBeNull();
        expect(calculateAge('', new Date(2024, 0, 1))).toBeNull();
    });

    it('identifica pacientes menores de idade', () => {
        expect(isPatientMinor('2010-01-01', new Date(2024, 0, 1))).toBe(true);
        expect(isPatientMinor('2006-01-01', new Date(2024, 0, 1))).toBe(false);
        expect(isPatientMinor('invalida', new Date(2024, 0, 1))).toBe(false);
    });

    it('identifica aniversário na data de referência', () => {
        expect(isBirthdayToday('1990-05-20', new Date(2024, 4, 20))).toBe(true);
        expect(isBirthdayToday('1990-05-20', new Date(2024, 4, 21))).toBe(false);
        expect(isBirthdayToday('1990-02-30', new Date(2024, 4, 20))).toBe(false);
        expect(isBirthdayToday('invalida', new Date(2024, 4, 20))).toBe(false);
    });

    it('descreve o motivo de exigência de responsável', () => {
        expect(getGuardianRequirementReason(true, true)).toBe(
            'paciente menor de 18 anos e com incapacidade civil/cognitiva',
        );
        expect(getGuardianRequirementReason(true, false)).toBe('paciente menor de 18 anos');
        expect(getGuardianRequirementReason(false, true)).toBe(
            'paciente com incapacidade civil/cognitiva',
        );
    });

    it('prioriza o nome social como nome de exibição', () => {
        expect(getPatientDisplayName({ fullName: 'Ana Souza', socialName: 'Ana' })).toBe('Ana');
        expect(getPatientDisplayName({ fullName: ' Ana Souza ', socialName: '   ' })).toBe(
            'Ana Souza',
        );
        expect(getPatientDisplayName({ fullName: 'Ana Souza', socialName: null })).toBe(
            'Ana Souza',
        );
    });

    it('resolve o plano de saúde para opção conhecida ou outro', () => {
        expect(resolveHealthPlanOption('unimed')).toBe('Unimed');
        expect(resolveHealthPlanOption('  BRADESCO SAÚDE ')).toBe('Bradesco Saúde');
        expect(resolveHealthPlanOption('Plano Regional')).toBe('__outro__');
        expect(resolveHealthPlanOption('')).toBe('');
        expect(resolveHealthPlanOption(null)).toBe('');
    });

    it('formata o endereço do paciente', () => {
        expect(
            formatPatientAddress({
                street: 'Rua A',
                streetNumber: '123',
                neighborhood: 'Centro',
                city: 'São Paulo',
                state: 'sp',
                zipCode: '01310100',
            }),
        ).toBe('Rua A, 123 · Centro · São Paulo - SP · CEP 01310-100');

        expect(
            formatPatientAddress({
                street: 'Rua A',
                streetNumber: null,
                neighborhood: null,
                city: null,
                state: null,
                zipCode: null,
            }),
        ).toBe('Rua A');

        expect(
            formatPatientAddress({
                street: null,
                streetNumber: null,
                neighborhood: null,
                city: null,
                state: null,
                zipCode: null,
            }),
        ).toBe('');
    });
});
