import { render, screen } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import {
    PatientRecordPageHeader,
    PatientRecordSectionHeading,
} from '../PatientRecordPageHeader';

describe('[UNIT TEST]: Cabeçalhos padronizados do prontuário', () => {
    it('renderiza título, descrição, adornos e ações do cabeçalho da página', () => {
        render(
            <PatientRecordPageHeader
                icon={Clock}
                title="Timeline"
                titleId="timeline-title"
                countLabel="5 registros"
                titleAdornment={<span>Novo</span>}
                description="Histórico cronológico do paciente."
                actions={<button type="button">Atualizar</button>}
            />,
        );

        const heading = screen.getByRole('heading', { level: 2, name: 'Timeline' });
        expect(heading).toHaveAttribute('id', 'timeline-title');
        expect(screen.getByText('5 registros')).toBeInTheDocument();
        expect(screen.getByText('Novo')).toBeInTheDocument();
        expect(screen.getByText('Histórico cronológico do paciente.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Atualizar' })).toBeInTheDocument();
    });

    it('omite o contêiner de ações quando nenhuma ação é informada', () => {
        const { container } = render(
            <PatientRecordPageHeader
                icon={Clock}
                title="Arquivos"
                description="Documentos enviados."
            />,
        );

        expect(screen.getByRole('heading', { level: 2, name: 'Arquivos' })).toBeInTheDocument();
        expect(container.querySelectorAll('header > *')).toHaveLength(1);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('renderiza título de seção com contador, descrição e id acessível', () => {
        const { container } = render(
            <PatientRecordSectionHeading
                title="Exames registrados"
                titleId="exams-title"
                countLabel="2 exames"
                description="Selecione um exame para visualizar."
                className="px-0"
            />,
        );

        const heading = screen.getByRole('heading', {
            level: 3,
            name: 'Exames registrados',
        });
        expect(heading).toHaveAttribute('id', 'exams-title');
        expect(screen.getByText('2 exames')).toBeInTheDocument();
        expect(screen.getByText('Selecione um exame para visualizar.')).toBeInTheDocument();
        expect(container.firstElementChild?.className).toContain('px-0');
        expect(container.firstElementChild?.className).not.toContain('px-1');
    });
});
