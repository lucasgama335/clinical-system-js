import { OtpCodeInput } from '@/shared/components/ui/OtpCodeInput';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

function Harness({
    error,
    onChangeSpy,
}: {
    error?: string;
    onChangeSpy?: (value: string) => void;
}) {
    const [value, setValue] = useState('');
    return (
        <OtpCodeInput
            label="Código de verificação"
            value={value}
            error={error}
            onChange={(next) => {
                setValue(next);
                onChangeSpy?.(next);
            }}
        />
    );
}

describe('[UNIT TEST]: OtpCodeInput', () => {
    it('renderiza 6 campos, avança o foco e monta o código completo', () => {
        const onChangeSpy = vi.fn();
        render(<Harness onChangeSpy={onChangeSpy} />);
        const inputs = screen.getAllByLabelText(/Dígito \d de 6/);
        expect(inputs).toHaveLength(6);

        fireEvent.change(inputs[0]!, { target: { value: '1' } });
        expect(inputs[0]).toHaveValue('1');
        expect(inputs[1]).toHaveFocus();

        for (let index = 1; index < 6; index += 1) {
            fireEvent.change(inputs[index]!, { target: { value: String(index + 1) } });
        }

        expect(onChangeSpy).toHaveBeenLastCalledWith('123456');
        expect(inputs[5]).toHaveValue('6');
        expect(inputs.every((input) => input.getAttribute('aria-invalid') === null)).toBe(true);
    });

    it('aceita colagem de código e preenche os campos', () => {
        const onChangeSpy = vi.fn();
        render(<Harness onChangeSpy={onChangeSpy} />);
        const inputs = screen.getAllByLabelText(/Dígito \d de 6/);

        fireEvent.paste(inputs[0]!, {
            clipboardData: { getData: () => '654-321' },
        });

        expect(inputs.map((input) => (input as HTMLInputElement).value)).toEqual([
            '6',
            '5',
            '4',
            '3',
            '2',
            '1',
        ]);
        expect(onChangeSpy).toHaveBeenLastCalledWith('654321');
    });

    it('exibe mensagem de erro acessível', () => {
        render(<Harness error="Digite os 6 dígitos." />);
        expect(screen.getByRole('alert')).toHaveTextContent('Digite os 6 dígitos.');
        expect(screen.getAllByLabelText(/Dígito \d de 6/)[0]).toHaveAttribute('aria-invalid', 'true');
    });
});
