import { normalizeRouteRoot } from '@/shared/config/appConfig';
import { describe, expect, it } from 'vitest';
import { APP_ROUTES, PUBLIC_ROUTE_TITLES } from '../routeMeta';

describe('[UNIT TEST]: metadados de rotas', () => {
    it('normaliza a raiz configurável das rotas', () => {
        expect(normalizeRouteRoot(undefined)).toBe('/app');
        expect(normalizeRouteRoot('   ')).toBe('/app');
        expect(normalizeRouteRoot('sistema/')).toBe('/sistema');
        expect(normalizeRouteRoot('/painel//')).toBe('/painel');
        expect(normalizeRouteRoot('/')).toBe('/app');
    });

    it('define as rotas estáticas principais', () => {
        expect(APP_ROUTES.home).toBe('/app');
        expect(APP_ROUTES.login).toBe('/login');
        expect(APP_ROUTES.patients).toBe('/app/pacientes');
        expect(APP_ROUTES.auditLogs).toBe('/app/auditoria');
    });

    it('define os padrões dinâmicos de paciente', () => {
        expect(APP_ROUTES.patientEdit).toBe('/app/pacientes/:patientId/editar');
        expect(APP_ROUTES.patientRecord).toBe('/app/pacientes/:patientId/prontuario');
        expect(APP_ROUTES.patientRecordRegistration).toBe(
            '/app/pacientes/:patientId/prontuario/cadastro',
        );
        expect(APP_ROUTES.patientRecordClinicalProfile).toBe(
            '/app/pacientes/:patientId/prontuario/perfil-clinico',
        );
        expect(APP_ROUTES.patientRecordEvolutions).toBe(
            '/app/pacientes/:patientId/prontuario/evolucoes',
        );
        expect(APP_ROUTES.patientRecordDocuments).toBe(
            '/app/pacientes/:patientId/prontuario/documentos/:documentSlug',
        );
        expect(APP_ROUTES.patientRecordTools).toBe(
            '/app/pacientes/:patientId/prontuario/ferramentas/:toolSlug',
        );
    });

    it('define os padrões dinâmicos administrativos', () => {
        expect(APP_ROUTES.departmentEdit).toBe('/app/departamentos/:departmentId/editar');
        expect(APP_ROUTES.financialExpenses).toBe('/app/financeiro/despesas');
        expect(APP_ROUTES.notices).toBe('/app/avisos');
        expect(APP_ROUTES.noticesNew).toBe('/app/avisos/novo');
        expect(APP_ROUTES.noticeEdit).toBe('/app/avisos/:noticeId/editar');
        expect(APP_ROUTES.userEdit).toBe('/app/usuarios/:userId/editar');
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
