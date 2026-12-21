import { describe, expect, it } from 'vitest';
import { capitalizeName, capitalizeWords } from '../capitalize-words';

describe('[UNIT TEST]: Util - capitalizeWords / capitalizeName', () => {
    it('deve capitalizar a primeira letra de cada palavra e converter as demais para minúsculas, inclusive com acentos e cedilha', () => {
        expect(capitalizeWords('clínica médica geral')).toBe('Clínica Médica Geral');
        expect(capitalizeWords('CLÍNICA MÉDICA GERAL')).toBe('Clínica Médica Geral');
        expect(capitalizeWords('áREA dE aTENÇÃO bÁSICA e uRGÊNCIA')).toBe('Área De Atenção Básica E Urgência');
        expect(capitalizeWords('sERVIÇO dE rECEPÇÃO e cOBRANÇA')).toBe('Serviço De Recepção E Cobrança');
    });

    it('deve converter siglas e palavras em caixa alta ou mista mantendo apenas a inicial maiúscula', () => {
        expect(capitalizeWords('TI / RH / UTI')).toBe('Ti / Rh / Uti');
        expect(capitalizeWords('lUCAS sANTOS rAMALHO')).toBe('Lucas Santos Ramalho');
    });

    it('deve normalizar espaços múltiplos internos e remover espaços nas extremidades', () => {
        expect(capitalizeWords('   sETOR   dE    eNFERMAGEM   ')).toBe('Setor De Enfermagem');
        expect(capitalizeWords('\t\n tRIAGEM   aMBULATORIAL \n\t')).toBe('Triagem Ambulatorial');
    });

    it('deve preservar separadores e pontuação capitalizando o próximo caractere alfanumérico', () => {
        expect(capitalizeWords('aTENDIMENTO cLÍNICO / tRIAGEM - sALA 02')).toBe('Atendimento Clínico / Triagem - Sala 02');
        expect(capitalizeWords('CONSULTÓRIO (ALA NORTE). SETOR_A')).toBe('Consultório (Ala Norte). Setor_a');
        expect(capitalizeWords("ÁLVARO JOÃO-PEDRO D'ÁVILA")).toBe("Álvaro João-Pedro D'Ávila");
    });

    it('deve lidar com string vazia ou apenas espaços retornando string vazia', () => {
        expect(capitalizeWords('')).toBe('');
        expect(capitalizeWords('     ')).toBe('');
    });

    it('deve exportar capitalizeName compartilhando a mesma implementação de capitalizeWords', () => {
        expect(capitalizeName).toBe(capitalizeWords);
        expect(capitalizeName('  mARIA   cLARA   dA   sILVA  ')).toBe('Maria Clara Da Silva');
    });
});
