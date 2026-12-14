import { DatabaseType } from '@/database';
import { auditLogs } from '@/database/schema';
import { lt } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { deleteInBatches } from '../delete-in-batches';

function createMockDb(rowCountsPerBatch: Array<number | null>) {
    let callIndex = 0;

    const limitMock = vi.fn().mockImplementation(() => ({ __subquery: true }));
    const selectWhereMock = vi.fn(() => ({ limit: limitMock }));
    const fromMock = vi.fn(() => ({ where: selectWhereMock }));
    const selectMock = vi.fn(() => ({ from: fromMock }));

    const deleteWhereMock = vi.fn(async () => {
        const rowCount = rowCountsPerBatch[callIndex] ?? 0;
        callIndex += 1;
        return { rowCount };
    });
    const deleteMock = vi.fn(() => ({ where: deleteWhereMock }));

    const db = {
        select: selectMock,
        delete: deleteMock,
    } as unknown as DatabaseType;

    return { db, selectMock, limitMock, deleteMock, deleteWhereMock };
}

describe('[UNIT TEST]: deleteInBatches', () => {
    it('deve parar na primeira iteração quando o lote retornar menos registros que batchSize', async () => {
        const { db, limitMock, deleteMock } = createMockDb([120]);

        const total = await deleteInBatches(db, auditLogs, auditLogs.id, lt(auditLogs.createdAt, new Date()), {
            batchSize: 500,
        });

        expect(total).toBe(120);
        expect(deleteMock).toHaveBeenCalledTimes(1);
        expect(limitMock).toHaveBeenCalledWith(500);
    });

    it('deve iterar múltiplos lotes até esgotar os registros elegíveis e somar o total removido', async () => {
        const { db, deleteMock } = createMockDb([100, 100, 35]);

        const total = await deleteInBatches(db, auditLogs, auditLogs.id, lt(auditLogs.createdAt, new Date()), {
            batchSize: 100,
            maxBatches: 10,
        });

        expect(total).toBe(235);
        expect(deleteMock).toHaveBeenCalledTimes(3);
    });

    it('deve respeitar o teto maxBatches para não segurar o ciclo de limpeza indefinidamente', async () => {
        const { db, deleteMock } = createMockDb([100, 100, 100, 100]);

        const total = await deleteInBatches(db, auditLogs, auditLogs.id, lt(auditLogs.createdAt, new Date()), {
            batchSize: 100,
            maxBatches: 2,
        });

        expect(total).toBe(200);
        expect(deleteMock).toHaveBeenCalledTimes(2);
    });

    it('deve tratar rowCount null como 0 e encerrar imediatamente', async () => {
        const { db, deleteMock } = createMockDb([null]);

        const total = await deleteInBatches(db, auditLogs, auditLogs.id, lt(auditLogs.createdAt, new Date()), {
            batchSize: 100,
        });

        expect(total).toBe(0);
        expect(deleteMock).toHaveBeenCalledTimes(1);
    });
});
