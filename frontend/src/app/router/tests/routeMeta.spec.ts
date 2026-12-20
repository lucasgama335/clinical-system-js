import { describe, expect, it } from 'vitest';
import { APP_ROUTES, PUBLIC_ROUTE_TITLES } from '../routeMeta';

describe('[UNIT TEST]: metadados de rotas', () => {
    it('define as rotas estáticas principais', () => {
        expect(APP_ROUTES.home).toBe('/app');
        expect(APP_ROUTES.login).toBe('/login');
        expect(APP_ROUTES.patients).toBe('/app/patients');
        expect(APP_ROUTES.auditLogs).toBe('/app/auditoria');
    });

    it('monta rotas dinâmicas de paciente', () => {
        expect(APP_ROUTES.patientEdit('p1')).toBe('/app/patients/p1/editar');
        expect(APP_ROUTES.patientRecord('p1')).toBe('/app/patients/p1/prontuario');
        expect(APP_ROUTES.patientRecordRegistration('p1')).toBe(
            '/app/patients/p1/prontuario/cadastro',
        );
        expect(APP_ROUTES.patientRecordClinicalProfile('p1')).toBe(
            '/app/patients/p1/prontuario/perfil-clinico',
        );
        expect(APP_ROUTES.patientRecordEvolutions('p1')).toBe(
            '/app/patients/p1/prontuario/evolucoes',
        );
        expect(APP_ROUTES.patientRecordDocuments('p1')).toBe(
            '/app/patients/p1/prontuario/documentos/atestados',
        );
        expect(APP_ROUTES.patientRecordDocuments('p1', 'receitas')).toBe(
            '/app/patients/p1/prontuario/documentos/receitas',
        );
        expect(APP_ROUTES.patientRecordTools('p1')).toBe(
            '/app/patients/p1/prontuario/ferramentas/odontograma',
        );
    });

    it('monta rotas dinâmicas administrativas', () => {
        expect(APP_ROUTES.departmentEdit('d1')).toBe('/app/departamentos/d1/editar');
        expect(APP_ROUTES.userEdit('u1')).toBe('/app/usuarios/u1/editar');
    });

    it('associa títulos às rotas públicas', () => {
        const resolveTitle = (pathname: string) =>
            PUBLIC_ROUTE_TITLES.find((entry) => entry.match(pathname))?.title;

        expect(resolveTitle('/login')).toBe('Entrar');
        expect(resolveTitle('/autenticacao-dois-fatores')).toBe('Autenticação em dois fatores');
        expect(resolveTitle('/recuperar-senha')).toBe('Recuperar senha');
        expect(resolveTitle('/confirmar-email')).toBe('Confirmar e-mail');
        expect(resolveTitle('/aceitar-termos')).toBe('Termos e consentimentos');
        expect(resolveTitle('/app')).toBeUndefined();
    });
});
