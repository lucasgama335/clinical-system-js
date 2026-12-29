import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '@/features/auth/types';
import { DashboardKpiStrip } from '../DashboardKpiStrip';

const currentUser = {
    id: 'user-1',
    firstName: 'Ana',
    lastName: 'Souza',
    email: 'ana@clinica.com',
    isEmailConfirmed: true,
    isSuperUser: true,
    isTwoFactorEnabled: true,
    isActive: true,
} as AuthenticatedUser;

function renderStrip(overrides: Partial<Parameters<typeof DashboardKpiStrip>[0]> = {}) {
    return render(
        <MemoryRouter>
            <DashboardKpiStrip
                currentUser={currentUser}
                canUsersShow
                canDepartmentsShow
                canPatientsShow
                loadingUsers={false}
                usersError={false}
                totalUsers={10}
                loadingConfirmedCount={false}
                confirmedUsers={8}
                pendingUsers={2}
                sampledUsersCount={10}
                twoFactorActiveCount={4}
                twoFactorAdoptionPercent={40}
                loadingDepartments={false}
                departmentsError={false}
                totalDepartments={3}
                loadingPatients={false}
                patientsError={false}
                totalPatients={42}
                patientsVisibilityScope="all"
                {...overrides}
            />
        </MemoryRouter>,
    );
}

describe('[UNIT TEST]: DashboardKpiStrip', () => {
    it('exibe o total de pacientes cadastrados no lugar do total de permissões do catálogo', () => {
        renderStrip();

        expect(screen.getByText('Pacientes cadastrados')).toBeInTheDocument();
        expect(screen.getByText('42')).toBeInTheDocument();
        expect(screen.getByText('Total de pacientes cadastrados')).toBeInTheDocument();
        expect(screen.queryByText(/Permissões no catálogo/i)).not.toBeInTheDocument();
    });

    it('indica escopo restrito quando o usuário só acessa parte dos pacientes', () => {
        renderStrip({ patientsVisibilityScope: 'scoped' });

        expect(screen.getByText('42')).toBeInTheDocument();
        expect(screen.getByText('Pacientes acessíveis ao seu perfil')).toBeInTheDocument();
    });

    it('mostra estado restrito sem permissão de visualização de pacientes', () => {
        renderStrip({ canPatientsShow: false, totalPatients: 0 });

        expect(screen.getByText('Pacientes cadastrados')).toBeInTheDocument();
        expect(screen.getByText('Restrito')).toBeInTheDocument();
    });
});
