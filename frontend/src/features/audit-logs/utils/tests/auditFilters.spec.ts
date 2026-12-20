import { describe, expect, it } from 'vitest';
import {
    buildAuditLogsQueryParams,
    countActiveAdvancedFilters,
    hasActiveAuditFilters,
    hasInvalidDateRange,
    INITIAL_AUDIT_FILTERS,
    isInvalidUuidInput,
    isValidUuid,
    type AuditLogsFilterState,
} from '../auditFilters';

const VALID_UUID = '123e4567-e89b-12d3-a456-426614174000';
const OTHER_UUID = '223e4567-e89b-12d3-a456-426614174000';

function filters(overrides: Partial<AuditLogsFilterState> = {}): AuditLogsFilterState {
    return { ...INITIAL_AUDIT_FILTERS, ...overrides };
}

describe('[UNIT TEST]: filtros de auditoria', () => {
    it('começa com todos os filtros vazios', () => {
        expect(Object.values(INITIAL_AUDIT_FILTERS).every((value) => value === '')).toBe(true);
        expect(isValidUuid(VALID_UUID)).toBe(true);
    });

    it('detecta entradas de UUID inválidas', () => {
        expect(isInvalidUuidInput('')).toBe(false);
        expect(isInvalidUuidInput('   ')).toBe(false);
        expect(isInvalidUuidInput(VALID_UUID)).toBe(false);
        expect(isInvalidUuidInput(`  ${VALID_UUID}  `)).toBe(false);
        expect(isInvalidUuidInput('abc')).toBe(true);
    });

    it('detecta intervalo de datas invertido', () => {
        expect(hasInvalidDateRange('', '')).toBe(false);
        expect(hasInvalidDateRange('2024-03-05', '')).toBe(false);
        expect(hasInvalidDateRange('2024-03-05', '2024-03-05')).toBe(false);
        expect(hasInvalidDateRange('2024-03-05', '2024-03-06')).toBe(false);
        expect(hasInvalidDateRange('2024-03-06', '2024-03-05')).toBe(true);
    });

    it('conta filtros avançados válidos', () => {
        expect(countActiveAdvancedFilters(filters())).toBe(0);

        expect(
            countActiveAdvancedFilters(
                filters({
                    startDate: '2024-03-01',
                    endDate: '2024-03-05',
                    actorId: VALID_UUID,
                    subjectId: 'invalido',
                    entityId: OTHER_UUID,
                }),
            ),
        ).toBe(4);

        expect(
            countActiveAdvancedFilters(
                filters({
                    startDate: '2024-03-10',
                    endDate: '2024-03-05',
                    actorId: VALID_UUID,
                    subjectId: OTHER_UUID,
                }),
            ),
        ).toBe(2);
    });

    it('indica se há algum filtro ativo', () => {
        expect(hasActiveAuditFilters(filters(), '')).toBe(false);
        expect(hasActiveAuditFilters(filters(), 'patient.created')).toBe(true);
        expect(hasActiveAuditFilters(filters({ entityType: 'patient' }), '')).toBe(true);
        expect(hasActiveAuditFilters(filters({ status: 'failure' }), '')).toBe(true);
        expect(hasActiveAuditFilters(filters({ startDate: '2024-01-01' }), '')).toBe(true);
        expect(hasActiveAuditFilters(filters({ actorId: '   ' }), '')).toBe(false);
        expect(hasActiveAuditFilters(filters({ entityId: 'x' }), '')).toBe(true);
    });

    it('monta os parâmetros da consulta com valores válidos', () => {
        const params = buildAuditLogsQueryParams(
            filters({
                entityType: 'patient',
                status: 'success',
                actorId: ` ${VALID_UUID} `,
                subjectId: 'curto',
                entityId: OTHER_UUID,
                startDate: '2024-03-05',
                endDate: '2024-03-06',
            }),
            'patient.created',
            50,
        );

        expect(params).toMatchObject({
            limit: 50,
            action: 'patient.created',
            entityType: 'patient',
            status: 'success',
            actorId: VALID_UUID,
            subjectId: undefined,
            entityId: OTHER_UUID,
        });
        expect(params.startDate).toBeDefined();
        expect(params.endDate).toBeDefined();
        expect(new Date(params.startDate as string).getDate()).toBe(5);
        expect(new Date(params.endDate as string).getDate()).toBe(6);
        expect(new Date(params.startDate as string).getTime()).toBeLessThan(
            new Date(params.endDate as string).getTime(),
        );
    });

    it('omite filtros vazios e intervalo inválido', () => {
        const params = buildAuditLogsQueryParams(
            filters({
                actorId: ' ',
                startDate: '2024-03-10',
                endDate: '2024-03-05',
            }),
            '',
            20,
        );

        expect(params).toEqual({
            limit: 20,
            action: undefined,
            entityType: undefined,
            status: undefined,
            actorId: undefined,
            subjectId: undefined,
            entityId: undefined,
            startDate: undefined,
            endDate: undefined,
        });

        const emptyDates = buildAuditLogsQueryParams(filters(), '', 10);
        expect(emptyDates.startDate).toBeUndefined();
        expect(emptyDates.endDate).toBeUndefined();
    });
});
