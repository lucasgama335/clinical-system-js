import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { departments, patientClinicalEvolutions, users } from '@/database/schema';
import { and, desc, eq, gte, ilike, inArray, isNotNull, lte, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
    CreatePatientClinicalEvolutionPersistenceInput,
    PatientClinicalEvolutionAccessPolicy,
    PatientClinicalEvolutionAuthorSummary,
    PatientClinicalEvolutionCursor,
    PatientClinicalEvolutionRecord,
    PatientClinicalEvolutionRow,
    PatientClinicalEvolutionsFilters,
    PatientClinicalEvolutionsFindManyResponse,
    PatientClinicalEvolutionView,
    UpdatePatientClinicalEvolutionPersistenceInput,
} from './patient-clinical-evolutions.types';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_PRINT_RESULTS = 500;
export interface IPatientClinicalEvolutionsRepository {
    findManyByPatient(
        patientId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        limit: number,
        filters?: PatientClinicalEvolutionsFilters,
        cursor?: PatientClinicalEvolutionCursor,
    ): Promise<PatientClinicalEvolutionsFindManyResponse>;
    findAuthorsByPatient(patientId: string, accessPolicy: PatientClinicalEvolutionAccessPolicy): Promise<PatientClinicalEvolutionAuthorSummary[]>;
    findAllByPatientAndAuthor(
        patientId: string,
        authorId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        maxResults?: number,
    ): Promise<{ evolutions: PatientClinicalEvolutionView[]; truncated: boolean }>;
    findByIdAndPatientId(id: string, patientId: string): Promise<PatientClinicalEvolutionView | null>;
    findByIdAndPatientIdForUpdate(id: string, patientId: string, db: TransactionClient): Promise<PatientClinicalEvolutionRecord | null>;
    create(data: CreatePatientClinicalEvolutionPersistenceInput, db?: TransactionClient): Promise<PatientClinicalEvolutionRecord>;
    update(id: string, patientId: string, data: UpdatePatientClinicalEvolutionPersistenceInput, db?: TransactionClient): Promise<PatientClinicalEvolutionRecord | null>;
    delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}
function formatPersonName(firstName: string | null | undefined, lastName: string | null | undefined, fallback: string | null | undefined): string | null {
    const liveName = [firstName, lastName].filter(Boolean).join(' ').trim();
    return liveName || fallback?.trim() || null;
}
function buildScopeCondition(accessPolicy: PatientClinicalEvolutionAccessPolicy): SQL | undefined {
    if (accessPolicy.scope === 'all') {
        return undefined;
    }
    const allowedAuthorIds = new Set<string>([...(accessPolicy.scope !== 'none' ? [accessPolicy.actorId] : []), ...(accessPolicy.grantedAuthorIds ?? [])]);
    const allowedDepartmentIds = new Set<string>([...(accessPolicy.scope === 'department' ? accessPolicy.departmentIds : []), ...(accessPolicy.grantedDepartmentIds ?? [])]);
    const branches: SQL[] = [];
    if (allowedAuthorIds.size > 0) {
        branches.push(inArray(patientClinicalEvolutions.authorId, [...allowedAuthorIds]));
    }
    if (allowedDepartmentIds.size > 0) {
        branches.push(inArray(patientClinicalEvolutions.departmentId, [...allowedDepartmentIds]));
    }
    if (branches.length === 0) {
        return sql`false`;
    }
    return branches.length === 1 ? branches[0] : or(...branches);
}
function mapJoinedRowToView(row: {
    evolution: PatientClinicalEvolutionRecord;
    authorFirstName: string | null;
    authorLastName: string | null;
    editorFirstName: string | null;
    editorLastName: string | null;
    liveDepartmentName: string | null;
}): PatientClinicalEvolutionView {
    const { evolution } = row;
    const resolvedAuthorName = formatPersonName(row.authorFirstName, row.authorLastName, evolution.authorName);
    const resolvedEditorName = formatPersonName(row.editorFirstName, row.editorLastName, evolution.updatedByName);
    const resolvedDepartmentName = row.liveDepartmentName?.trim() || evolution.departmentName?.trim() || null;
    return {
        id: evolution.id,
        patientId: evolution.patientId,
        consultationType: evolution.consultationType,
        occurredAt: evolution.occurredAt,
        chiefComplaint: evolution.chiefComplaint,
        subjective: evolution.subjective,
        objective: evolution.objective,
        assessment: evolution.assessment,
        plan: evolution.plan,
        diagnoses: evolution.diagnoses,
        vitalSigns: evolution.vitalSigns,
        author: evolution.authorId || resolvedAuthorName ? { id: evolution.authorId, name: resolvedAuthorName ?? 'Profissional da equipe' } : null,
        department: evolution.departmentId || resolvedDepartmentName ? { id: evolution.departmentId, name: resolvedDepartmentName ?? 'Departamento' } : null,
        updatedBy: evolution.updatedById || resolvedEditorName ? { id: evolution.updatedById, name: resolvedEditorName ?? 'Profissional da equipe' } : null,
        createdAt: evolution.createdAt,
        updatedAt: evolution.updatedAt,
    };
}
export class DrizzlePatientClinicalEvolutionsRepository implements IPatientClinicalEvolutionsRepository {
    constructor(private readonly db: DatabaseType) {}
    async findManyByPatient(
        patientId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        limit: number,
        filters?: PatientClinicalEvolutionsFilters,
        cursor?: PatientClinicalEvolutionCursor,
    ): Promise<PatientClinicalEvolutionsFindManyResponse> {
        if (!UUID_REGEX.test(patientId)) {
            return { evolutions: [], hasMore: false };
        }
        const authorUsers = alias(users, 'evolution_author_users');
        const editorUsers = alias(users, 'evolution_editor_users');
        const conditions: SQL[] = [eq(patientClinicalEvolutions.patientId, patientId)];
        if (filters?.onlyMine) {
            if (accessPolicy.scope === 'none') {
                return { evolutions: [], hasMore: false };
            }
            conditions.push(eq(patientClinicalEvolutions.authorId, accessPolicy.actorId));
        } else {
            const scopeCondition = buildScopeCondition(accessPolicy);
            if (scopeCondition) {
                conditions.push(scopeCondition);
            }
        }
        if (filters?.authorId) {
            conditions.push(eq(patientClinicalEvolutions.authorId, filters.authorId));
        }
        if (filters?.consultationType) {
            conditions.push(eq(patientClinicalEvolutions.consultationType, filters.consultationType));
        }
        if (filters?.departmentId) {
            conditions.push(eq(patientClinicalEvolutions.departmentId, filters.departmentId));
        }
        if (filters?.search && filters.search.trim().length > 0) {
            const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
            const searchCondition = or(
                ilike(patientClinicalEvolutions.chiefComplaint, pattern),
                ilike(patientClinicalEvolutions.subjective, pattern),
                ilike(patientClinicalEvolutions.objective, pattern),
                ilike(patientClinicalEvolutions.assessment, pattern),
                ilike(patientClinicalEvolutions.plan, pattern),
                sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${patientClinicalEvolutions.diagnoses}) AS d WHERE d->>'code' ILIKE ${pattern} OR d->>'description' ILIKE ${pattern})`,
            );
            if (searchCondition) {
                conditions.push(searchCondition);
            }
        }
        if (filters?.startDate) {
            conditions.push(gte(patientClinicalEvolutions.occurredAt, filters.startDate));
        }
        if (filters?.endDate) {
            conditions.push(lte(patientClinicalEvolutions.occurredAt, filters.endDate));
        }
        if (cursor) {
            conditions.push(sql`(${patientClinicalEvolutions.occurredAt}, ${patientClinicalEvolutions.id}) < (${cursor.occurredAtRaw}::timestamptz, ${cursor.id}::uuid)`);
        }
        const rows = await this.db
            .select({
                evolution: patientClinicalEvolutions,
                occurredAtRaw: sql<string>`${patientClinicalEvolutions.occurredAt}::text`,
                authorFirstName: authorUsers.firstName,
                authorLastName: authorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
                liveDepartmentName: departments.name,
            })
            .from(patientClinicalEvolutions)
            .leftJoin(authorUsers, eq(patientClinicalEvolutions.authorId, authorUsers.id))
            .leftJoin(editorUsers, eq(patientClinicalEvolutions.updatedById, editorUsers.id))
            .leftJoin(departments, eq(patientClinicalEvolutions.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(desc(patientClinicalEvolutions.occurredAt), desc(patientClinicalEvolutions.id))
            .limit(limit + 1);
        const hasMore = rows.length > limit;
        const sliced = hasMore ? rows.slice(0, limit) : rows;
        const evolutions: PatientClinicalEvolutionRow[] = sliced.map((row) => ({
            ...mapJoinedRowToView(row),
            occurredAtRaw: row.occurredAtRaw,
        }));
        return { evolutions, hasMore };
    }
    async findAuthorsByPatient(patientId: string, accessPolicy: PatientClinicalEvolutionAccessPolicy): Promise<PatientClinicalEvolutionAuthorSummary[]> {
        if (!UUID_REGEX.test(patientId)) {
            return [];
        }
        const conditions: SQL[] = [eq(patientClinicalEvolutions.patientId, patientId), isNotNull(patientClinicalEvolutions.authorId)];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        const rows = await this.db
            .select({
                authorId: patientClinicalEvolutions.authorId,
                firstName: users.firstName,
                lastName: users.lastName,
                snapshotAuthorName: sql<string | null>`max(${patientClinicalEvolutions.authorName})`,
                evolutionsCount: sql<number>`count(*)::int`,
            })
            .from(patientClinicalEvolutions)
            .leftJoin(users, eq(patientClinicalEvolutions.authorId, users.id))
            .where(and(...conditions))
            .groupBy(patientClinicalEvolutions.authorId, users.firstName, users.lastName);
        return rows
            .filter((row): row is typeof row & { authorId: string } => typeof row.authorId === 'string')
            .map((row) => ({
                id: row.authorId,
                name: formatPersonName(row.firstName, row.lastName, row.snapshotAuthorName) ?? 'Profissional da equipe',
                evolutionsCount: Number(row.evolutionsCount),
            }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }
    async findAllByPatientAndAuthor(
        patientId: string,
        authorId: string,
        accessPolicy: PatientClinicalEvolutionAccessPolicy,
        maxResults = DEFAULT_MAX_PRINT_RESULTS,
    ): Promise<{ evolutions: PatientClinicalEvolutionView[]; truncated: boolean }> {
        if (!UUID_REGEX.test(patientId) || !UUID_REGEX.test(authorId)) {
            return { evolutions: [], truncated: false };
        }
        const authorUsers = alias(users, 'evolution_print_author_users');
        const editorUsers = alias(users, 'evolution_print_editor_users');
        const conditions: SQL[] = [eq(patientClinicalEvolutions.patientId, patientId), eq(patientClinicalEvolutions.authorId, authorId)];
        const scopeCondition = buildScopeCondition(accessPolicy);
        if (scopeCondition) {
            conditions.push(scopeCondition);
        }
        const boundedMax = Math.max(1, Math.min(maxResults, DEFAULT_MAX_PRINT_RESULTS));
        const rows = await this.db
            .select({
                evolution: patientClinicalEvolutions,
                authorFirstName: authorUsers.firstName,
                authorLastName: authorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
                liveDepartmentName: departments.name,
            })
            .from(patientClinicalEvolutions)
            .leftJoin(authorUsers, eq(patientClinicalEvolutions.authorId, authorUsers.id))
            .leftJoin(editorUsers, eq(patientClinicalEvolutions.updatedById, editorUsers.id))
            .leftJoin(departments, eq(patientClinicalEvolutions.departmentId, departments.id))
            .where(and(...conditions))
            .orderBy(desc(patientClinicalEvolutions.occurredAt), desc(patientClinicalEvolutions.id))
            .limit(boundedMax + 1);
        const truncated = rows.length > boundedMax;
        const sliced = truncated ? rows.slice(0, boundedMax) : rows;
        return {
            evolutions: sliced.map(mapJoinedRowToView),
            truncated,
        };
    }
    async findByIdAndPatientId(id: string, patientId: string): Promise<PatientClinicalEvolutionView | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const authorUsers = alias(users, 'evolution_detail_author_users');
        const editorUsers = alias(users, 'evolution_detail_editor_users');
        const [row] = await this.db
            .select({
                evolution: patientClinicalEvolutions,
                authorFirstName: authorUsers.firstName,
                authorLastName: authorUsers.lastName,
                editorFirstName: editorUsers.firstName,
                editorLastName: editorUsers.lastName,
                liveDepartmentName: departments.name,
            })
            .from(patientClinicalEvolutions)
            .leftJoin(authorUsers, eq(patientClinicalEvolutions.authorId, authorUsers.id))
            .leftJoin(editorUsers, eq(patientClinicalEvolutions.updatedById, editorUsers.id))
            .leftJoin(departments, eq(patientClinicalEvolutions.departmentId, departments.id))
            .where(and(eq(patientClinicalEvolutions.id, id), eq(patientClinicalEvolutions.patientId, patientId)));
        if (!row) {
            return null;
        }
        return mapJoinedRowToView(row);
    }
    async findByIdAndPatientIdForUpdate(id: string, patientId: string, db: TransactionClient): Promise<PatientClinicalEvolutionRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const [row] = await db
            .select()
            .from(patientClinicalEvolutions)
            .where(and(eq(patientClinicalEvolutions.id, id), eq(patientClinicalEvolutions.patientId, patientId)))
            .for('update');
        return row ?? null;
    }
    async create(data: CreatePatientClinicalEvolutionPersistenceInput, db?: TransactionClient): Promise<PatientClinicalEvolutionRecord> {
        const executor = db || this.db;
        const [created] = await executor.insert(patientClinicalEvolutions).values(data).returning();
        return created;
    }
    async update(id: string, patientId: string, data: UpdatePatientClinicalEvolutionPersistenceInput, db?: TransactionClient): Promise<PatientClinicalEvolutionRecord | null> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return null;
        }
        const executor = db || this.db;
        const [updated] = await executor
            .update(patientClinicalEvolutions)
            .set({ ...data, updatedAt: sql`GREATEST(now(), ${patientClinicalEvolutions.updatedAt} + interval '1 millisecond')` })
            .where(and(eq(patientClinicalEvolutions.id, id), eq(patientClinicalEvolutions.patientId, patientId)))
            .returning();
        return updated ?? null;
    }
    async delete(id: string, patientId: string, db?: TransactionClient): Promise<boolean> {
        if (!UUID_REGEX.test(id) || !UUID_REGEX.test(patientId)) {
            return false;
        }
        const executor = db || this.db;
        const deleted = await executor
            .delete(patientClinicalEvolutions)
            .where(and(eq(patientClinicalEvolutions.id, id), eq(patientClinicalEvolutions.patientId, patientId)))
            .returning({ id: patientClinicalEvolutions.id });
        return deleted.length > 0;
    }
    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
