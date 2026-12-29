import { z } from 'zod';

const MAX_DEPARTMENT_FILTER_IDS = 50;

/**
 * Aceita `departmentIds=uuid1,uuid2` (lista separada por vírgula) ou parâmetros repetidos/array,
 * removendo vazios e duplicados.
 */
export const departmentIdsQuerySchema = z.preprocess(
    (value) => {
        if (value === undefined || value === null) return undefined;
        if (Array.isArray(value)) {
            const flattened = value.flatMap((item) => (typeof item === 'string' ? item.split(',') : [item]));
            const normalized = flattened.map((item) => (typeof item === 'string' ? item.trim() : item)).filter((item) => item !== '');
            return normalized.length > 0 ? normalized : undefined;
        }
        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed) return undefined;
            return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
        }
        return value;
    },
    z
        .array(z.uuid('O ID do departamento não é um UUID válido.'))
        .max(MAX_DEPARTMENT_FILTER_IDS, `Selecione no máximo ${MAX_DEPARTMENT_FILTER_IDS} departamentos.`)
        .transform((ids) => [...new Set(ids)])
        .optional(),
);
