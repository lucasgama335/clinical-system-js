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
        expect(getAuditActionLabel('acao.desconhecida')).toBe('acao.desconhecida');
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
