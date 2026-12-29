import type { CommissionBase } from '@/database/schemas/financial.schema';

/** Percentual padrão de repasse do profissional: 70% (em basis points). */
export const DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS = 7000;

/** Base de cálculo padrão do repasse: valor líquido. */
export const DEFAULT_PROFESSIONAL_COMMISSION_BASE: CommissionBase = 'net';
