import { describe, expect, it } from 'vitest';
import { capitalizeWords } from '../capitalize-words';

describe('[UNIT TEST]: Util - capitalizeWords', () => {
    it('deve capitalizar a primeira letra de cada palavra, inclusive acentuadas e com cedilha', () => {
        expect(capitalizeWords('clínica médica geral')).toBe('Clínica Médica Geral');
        expect(capitalizeWords('área de atenção básica e urgência')).toBe('Área De Atenção Básica E Urgência');
        expect(capitalizeWords('serviço de recepção e cobrança')).toBe('Serviço De Recepção E Cobrança');
    });

    it('deve normalizar espaços múltiplos internos e remover espaços nas extremidades', () => {
        expect(capitalizeWords('   setor   de    enfermagem   ')).toBe('Setor De Enfermagem');
        expect(capitalizeWords('\t\n triagem   ambulatorial \n\t')).toBe('Triagem Ambulatorial');
    });

    it('deve preservar separadores e pontuação capitalizando o próximo caractere alfanumérico', () => {
        expect(capitalizeWords('atendimento clínico / triagem - sala 02')).toBe('Atendimento Clínico / Triagem - Sala 02');
        expect(capitalizeWords('consultório (ala norte). setor_a')).toBe('Consultório (Ala Norte). Setor_a');
    });

    it('deve lidar com string vazia ou apenas espaços retornando string vazia', () => {
        expect(capitalizeWords('')).toBe('');
        expect(capitalizeWords('     ')).toBe('');
    });
});