import { userDepartments } from '@/database/schema';
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/**
 * Condição SQL que verifica se o profissional (usuário) informado está vinculado a pelo menos
 * um dos departamentos selecionados (`user_departments`).
 */
export function buildProfessionalInDepartmentsSql(professionalColumn: SQLWrapper, departmentIds: readonly string[]): SQL {
    const ids = sql.join(
        departmentIds.map((id) => sql`${id}`),
        sql`, `,
    );
    return sql`EXISTS (SELECT 1 FROM ${userDepartments} ud WHERE ud.user_id = ${professionalColumn} AND ud.department_id IN (${ids}))`;
}
