import { describe, expect, it } from 'vitest';
import {
    AUDIT_ENTITY_OPTIONS,
    getAuditActionLabel,
    getAuditEntityLabel,
    shortenUuid,
} from '../auditLabels';

describe('[UNIT TEST]: rótulos de auditoria', () => {
    it('traduz tipos de entidade conhecidos e mantém desconhecidos', () => {
        expect(getAuditEntityLabel('patient')).toBe('Paciente');
        expect(getAuditEntityLabel('financial_order')).toBe('Lançamento financeiro');
        expect(getAuditEntityLabel('entidade_custom')).toBe('entidade_custom');
    });

    it('traduz ações conhecidas e mantém desconhecidas', () => {
        expect(getAuditActionLabel('patient.created')).toBe('Paciente cadastrado');
        expect(getAuditActionLabel('auth.2fa_enabled')).toBe('2FA ativado');
        expect(getAuditActionLabel('patient.avatar_updated')).toBe('Foto de paciente atualizada');
        expect(getAuditActionLabel('patient.avatar_removed')).toBe('Foto de paciente removida');
        expect(getAuditActionLabel('user.avatar_updated')).toBe('Foto de usuário atualizada');
        expect(getAuditActionLabel('user.avatar_removed')).toBe('Foto de usuário removida');
        expect(getAuditActionLabel('upload.completed')).toBe('Upload de arquivo concluído');
        expect(getAuditActionLabel('upload.discarded')).toBe('Upload de arquivo descartado');
        expect(getAuditActionLabel('patient.budget_viewed')).toBe('Orçamento visualizado');
        expect(getAuditActionLabel('patient.budget_contract_saved')).toBe('Contrato do orçamento salvo');
        expect(getAuditActionLabel('patient.budgets_listed')).toBe('Orçamentos do paciente consultados');
        expect(getAuditActionLabel('patient.budget_approved')).toBe('Orçamento aprovado');
        expect(getAuditActionLabel('permission_template.created')).toBe('Modelo de permissões criado');
        expect(getAuditActionLabel('acao.desconhecida')).toBe('acao.desconhecida');
    });

    it('traduz entidades de orçamento, arquivos, tomografias e modelos de permissões', () => {
        expect(getAuditEntityLabel('patient_budget')).toBe('Orçamento do paciente');
        expect(getAuditEntityLabel('patient_budget_contract')).toBe('Contrato do orçamento');
        expect(getAuditEntityLabel('patient_file')).toBe('Arquivo do paciente');
        expect(getAuditEntityLabel('patient_tomography')).toBe('Tomografia do paciente');
        expect(getAuditEntityLabel('patient_tomography_import')).toBe('Importação de tomografia');
        expect(getAuditEntityLabel('permission_template')).toBe('Modelo de permissões');
    });

    it('traduz entidades de upload', () => {
        expect(getAuditEntityLabel('upload')).toBe('Upload / Arquivo');
        expect(AUDIT_ENTITY_OPTIONS).toContainEqual({ value: 'upload', label: 'Upload / Arquivo' });
    });

    it('encurta UUIDs longos para exibição', () => {
        expect(shortenUuid(null)).toBe('—');
        expect(shortenUuid('')).toBe('—');
        expect(shortenUuid('12345678901')).toBe('12345678901');
        expect(shortenUuid('1234567890123')).toBe('1234567890123');
        expect(shortenUuid('12345678-1234-1234-1234-123456789abc')).toBe('12345678…9abc');
    });

    it('lista opções de entidades sem duplicidades', () => {
        const values = AUDIT_ENTITY_OPTIONS.map((option) => option.value);
        expect(new Set(values).size).toBe(values.length);
        expect(values).toContain('consent');
    });
});
