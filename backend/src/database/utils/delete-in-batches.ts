import { DatabaseType } from '@/database';
import { inArray, SQL } from 'drizzle-orm';
import { PgColumn, PgTable } from 'drizzle-orm/pg-core';

export interface DeleteInBatchesOptions {
    batchSize?: number;
    maxBatches?: number;
}

export const DEFAULT_DELETE_BATCH_SIZE = 5_000;
export const DEFAULT_MAX_DELETE_BATCHES = 50;

/**
 * Executa DELETE em lotes limitados por subconsulta de PK (`LIMIT batchSize`),
 * evitando estourar `statement_timeout`, travar autovacuum ou gerar bloat de WAL
 * em expurgos acumulados.
 */
export async function deleteInBatches(db: DatabaseType, table: PgTable, idColumn: PgColumn, where: SQL | undefined, options: DeleteInBatchesOptions = {}): Promise<number> {
    const batchSize = Math.max(1, options.batchSize ?? DEFAULT_DELETE_BATCH_SIZE);
    const maxBatches = Math.max(1, options.maxBatches ?? DEFAULT_MAX_DELETE_BATCHES);

    let totalDeleted = 0;

    for (let batch = 0; batch < maxBatches; batch++) {
        const batchIdsSubquery = db.select({ id: idColumn }).from(table).where(where).limit(batchSize);
        const result = await db.delete(table).where(inArray(idColumn, batchIdsSubquery));
        const deletedCount = result.rowCount ?? 0;

        totalDeleted += deletedCount;

        if (deletedCount < batchSize) {
            break;
        }
    }

    return totalDeleted;
}
