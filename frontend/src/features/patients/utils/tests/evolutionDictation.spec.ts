import { insertDictationText } from '../evolutionDictation';
import { describe, expect, it } from 'vitest';

describe('[UNIT TEST]: insertDictationText', () => {
    it('preenche um campo vazio sem espaços extras', () => {
        expect(
            insertDictationText({
                currentValue: '',
                index: 0,
                chunk: '  Paciente   relata dor  ',
                maxLength: 5000,
            }),
        ).toEqual({
            value: 'Paciente relata dor',
            nextIndex: 19,
            insertedLength: 19,
            truncated: false,
        });
    });

    it('acrescenta um espaço antes do texto quando o campo não termina em espaço', () => {
        const result = insertDictationText({
            currentValue: 'Paciente refere dor',
            index: 19,
            chunk: 'há três dias',
            maxLength: 5000,
        });

        expect(result).toEqual({
            value: 'Paciente refere dor há três dias',
            nextIndex: 32,
            insertedLength: 13,
            truncated: false,
        });
    });

    it('não duplica espaço quando o campo já termina em espaço ou quebra de linha', () => {
        expect(
            insertDictationText({
                currentValue: 'Paciente refere dor ',
                index: 20,
                chunk: 'há três dias',
                maxLength: 5000,
            })?.value,
        ).toBe('Paciente refere dor há três dias');

        expect(
            insertDictationText({
                currentValue: 'Paciente refere dor\n',
                index: 20,
                chunk: 'há três dias',
                maxLength: 5000,
            })?.value,
        ).toBe('Paciente refere dor\nhá três dias');
    });

    it('insere no meio respeitando o espaçamento antes e depois', () => {
        const result = insertDictationText({
            currentValue: 'Paciente refere dor.',
            index: 19,
            chunk: 'há três dias',
            maxLength: 5000,
        });

        expect(result).toEqual({
            value: 'Paciente refere dor há três dias.',
            nextIndex: 32,
            insertedLength: 13,
            truncated: false,
        });
    });

    it('separa por espaço quando a posição do cursor divide duas palavras', () => {
        const first = insertDictationText({
            currentValue: 'abc def',
            index: 3,
            chunk: 'xyz',
            maxLength: 5000,
        });
        expect(first?.value).toBe('abc xyz def');
        expect(first?.nextIndex).toBe(7);

        const second = insertDictationText({
            currentValue: first?.value ?? '',
            index: first?.nextIndex ?? 0,
            chunk: '123',
            maxLength: 5000,
        });
        expect(second?.value).toBe('abc xyz 123 def');
        expect(second?.nextIndex).toBe(11);
    });

    it('substitui o trecho selecionado na primeira inserção', () => {
        const result = insertDictationText({
            currentValue: 'Paciente nega dor',
            index: 9,
            replaceEndIndex: 13,
            chunk: 'refere',
            maxLength: 5000,
        });

        expect(result).toEqual({
            value: 'Paciente refere dor',
            nextIndex: 15,
            insertedLength: 6,
            truncated: false,
        });
    });

    it('limita o texto ao máximo do campo e informa o corte', () => {
        expect(
            insertDictationText({
                currentValue: '',
                index: 0,
                chunk: 'abcdefghijkl',
                maxLength: 10,
            }),
        ).toEqual({
            value: 'abcdefghij',
            nextIndex: 10,
            insertedLength: 10,
            truncated: true,
        });

        const withExistingText = insertDictationText({
            currentValue: '12345',
            index: 5,
            chunk: 'abcdefghij',
            maxLength: 10,
        });
        expect(withExistingText).toEqual({
            value: '12345 abcd',
            nextIndex: 10,
            insertedLength: 5,
            truncated: true,
        });
    });

    it('retorna null quando não há espaço para inserir nada', () => {
        expect(
            insertDictationText({
                currentValue: '1234567890',
                index: 10,
                chunk: 'abc',
                maxLength: 10,
            }),
        ).toBeNull();

        expect(
            insertDictationText({
                currentValue: '1234567890',
                index: 5,
                replaceEndIndex: 10,
                chunk: 'abc',
                maxLength: 10,
            })?.value,
        ).toBe('12345 abc');
    });

    it('ignora texto vazio e normaliza índices fora dos limites', () => {
        expect(
            insertDictationText({
                currentValue: 'abc',
                index: 0,
                chunk: '   ',
                maxLength: 100,
            }),
        ).toBeNull();

        expect(
            insertDictationText({
                currentValue: 'abc',
                index: 999,
                chunk: 'def',
                maxLength: 100,
            }),
        ).toEqual({
            value: 'abc def',
            nextIndex: 7,
            insertedLength: 4,
            truncated: false,
        });
    });
});
