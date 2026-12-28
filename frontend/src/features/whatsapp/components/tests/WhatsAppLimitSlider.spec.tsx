import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WhatsAppLimitSlider } from '../WhatsAppLimitSlider';

describe('[UNIT TEST]: Slider de limite do WhatsApp', () => {
    it('exibe o valor formatado e altera pelo slider', () => {
        const onChange = vi.fn();
        render(
            <WhatsAppLimitSlider
                id="daily-limit"
                label="Mensagens por dia"
                description="Total de envios por dia."
                value={20}
                max={100}
                defaultValue={20}
                unit="dia"
                allowUnlimited
                onChange={onChange}
            />,
        );

        expect(screen.getByText('20/dia')).toBeInTheDocument();
        const slider = screen.getByRole('slider', { name: 'Mensagens por dia' });
        expect(slider).toHaveValue('20');

        fireEvent.change(slider, { target: { value: '45' } });
        expect(onChange).toHaveBeenCalledWith(45);
    });

    it('marca como ilimitado, desabilita o slider e restaura o padrão ao desmarcar', () => {
        const onChange = vi.fn();
        render(
            <WhatsAppLimitSlider
                id="recommendation-limit"
                label="Recomendações por dia"
                description="Aniversários e avaliações."
                value={null}
                max={100}
                defaultValue={25}
                unit="dia"
                allowUnlimited
                onChange={onChange}
            />,
        );

        const slider = screen.getByRole('slider', { name: 'Recomendações por dia' });
        const checkbox = screen.getByRole('checkbox', { name: 'Ilimitado' });
        expect(slider).toBeDisabled();
        expect(checkbox).toBeChecked();
        expect(screen.getAllByText('Ilimitado').length).toBeGreaterThanOrEqual(1);

        fireEvent.click(checkbox);
        expect(onChange).toHaveBeenCalledWith(25);
    });

    it('não exibe opção de ilimitado quando o campo não permite', () => {
        render(
            <WhatsAppLimitSlider
                id="hourly-limit"
                label="Mensagens por hora"
                description="Envios em 60 minutos."
                value={15}
                max={30}
                defaultValue={15}
                unit="hora"
                onChange={vi.fn()}
            />,
        );

        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(screen.getByText('15/hora')).toBeInTheDocument();
    });
});
