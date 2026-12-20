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
        expect(getAuditActionLabel('acao.desconhecida')).toBe('acao.desconhecida');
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
