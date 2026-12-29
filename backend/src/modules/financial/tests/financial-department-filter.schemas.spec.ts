import { describe, expect, it } from 'vitest';
import { financialOrdersListQuerySchema } from '../schemas/financial-orders.schemas';
import { payoutStatementQuerySchema, professionalPayoutsListQuerySchema } from '../schemas/professional-payouts.schemas';

const DEPT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const DEPT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';

describe('[UNIT TEST]: Filtros financeiros por departamento', () => {
    it('aceita departmentIds separado por vírgula, remove duplicados e aceita lista', () => {
        const parsed = financialOrdersListQuerySchema.parse({
            departmentIds: `${DEPT_A}, ${DEPT_B}, ${DEPT_A}`,
        });
        expect(parsed.departmentIds).toEqual([DEPT_A, DEPT_B]);

        const parsedArray = financialOrdersListQuerySchema.parse({
            departmentIds: [DEPT_A, `${DEPT_B},${DEPT_A}`],
        });
        expect(parsedArray.departmentIds).toEqual([DEPT_A, DEPT_B]);

        expect(financialOrdersListQuerySchema.parse({ departmentIds: '' }).departmentIds).toBeUndefined();
    });

    it('rejeita departamento com UUID inválido nos filtros de lançamentos, extrato e lotes', () => {
        expect(() => financialOrdersListQuerySchema.parse({ departmentIds: 'nao-e-uuid' })).toThrow();
        expect(() => payoutStatementQuerySchema.parse({ departmentIds: 'nao-e-uuid' })).toThrow();
        expect(() => professionalPayoutsListQuerySchema.parse({ departmentIds: 'nao-e-uuid' })).toThrow();
    });

    it('aplica o filtro também nos schemas de extrato e histórico de repasses', () => {
        expect(payoutStatementQuerySchema.parse({ departmentIds: DEPT_A }).departmentIds).toEqual([DEPT_A]);
        expect(professionalPayoutsListQuerySchema.parse({ departmentIds: `${DEPT_A},${DEPT_B}` }).departmentIds).toEqual([
            DEPT_A,
            DEPT_B,
        ]);
    });
});
