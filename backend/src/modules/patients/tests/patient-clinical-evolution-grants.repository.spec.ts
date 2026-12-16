import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ClinicalEvolutionGrantKeyCriteria,
    DrizzlePatientClinicalEvolutionGrantsRepository,
} from '../repositories/patient-clinical-evolution-grants.repository';
import { ClinicalEvolutionGrantRecord } from '../types/patient-clinical-evolution-grants.types';

const GRANT_ID = '11111111-1111-4111-8111-111111111111';
const GRANTEE_ID = '22222222-2222-4222-8222-222222222222';
const PATIENT_ID = '33333333-3333-4333-8333-333333333333';
const AUTHOR_ID = '44444444-4444-4444-8444-444444444444';
const DEPT_ID = '550e8400-e29b-41d4-a716-446655440000';
const ADMIN_ID = '660e8400-e29b-41d4-a716-446655440001';

function makeGrantRecord(overrides: Partial<ClinicalEvolutionGrantRecord> = {}): ClinicalEvolutionGrantRecord {
    const now = new Date('2026-12-16T10:00:00.000Z');
    return {
        id: GRANT_ID,
        granteeUserId: GRANTEE_ID,
        patientId: PATIENT_ID,
        targetType: 'author',
        targetAuthorId: AUTHOR_ID,
        targetDepartmentId: null,
        expiresAt: null,
        reason: 'Interconsulta',
        grantedById: ADMIN_ID,
        createdAt: now,
        ...overrides,
    };
}

describe('[UNIT TEST]: DrizzlePatientClinicalEvolutionGrantsRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let deleteMock: ReturnType<typeof vi.fn>;
    let transactionMock: ReturnType<typeof vi.fn>;
    let repository: DrizzlePatientClinicalEvolutionGrantsRepository;

    beforeEach(() => {
        selectMock = vi.fn();
        insertMock = vi.fn();
        deleteMock = vi.fn();
        transactionMock = vi.fn();

        const mockDb = {
            select: selectMock,
            insert: insertMock,
            delete: deleteMock,
            transaction: transactionMock,
        } as unknown as DatabaseType;

        repository = new DrizzlePatientClinicalEvolutionGrantsRepository(mockDb);
    });

    describe('[security]: guardas anti-22P02 para UUIDs inválidos', () => {
        it('não deve consultar PostgreSQL quando IDs informados não forem UUID válidos', async () => {
            expect(await repository.findById('nao-uuid')).toBeNull();
            expect(await repository.findViewById('nao-uuid')).toBeNull();
            expect(await repository.deleteById('nao-uuid')).toBeNull();
            expect(await repository.hasActiveReadGrant({ granteeUserId: 'nao-uuid', patientId: PATIENT_ID, authorId: AUTHOR_ID, departmentId: null })).toBe(false);
            expect(await repository.hasActiveReadGrant({ granteeUserId: GRANTEE_ID, patientId: PATIENT_ID, authorId: null, departmentId: null })).toBe(false);
            expect(await repository.findActiveAuthorAndDepartmentIds({ granteeUserId: 'nao-uuid', patientId: PATIENT_ID })).toEqual({ authorIds: [], departmentIds: [] });
            expect(await repository.listGrants({ granteeUserId: 'nao-uuid', includeExpired: false })).toEqual([]);
            expect(await repository.listGrants({ patientId: 'nao-uuid', includeExpired: false })).toEqual([]);

            expect(selectMock).not.toHaveBeenCalled();
            expect(deleteMock).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #findViewById com tx opcional', () => {
        it('deve consultar usando tx quando informado e mapear ClinicalEvolutionGrantView', async () => {
            const grant = makeGrantRecord();
            const rawRow = {
                grant,
                granteeFirstName: 'Bruno',
                granteeLastName: 'Mendes',
                granteeEmail: 'bruno@clinica.com',
                patientFullName: 'Maria Silva',
                patientSocialName: null,
                targetAuthorFirstName: 'Ana',
                targetAuthorLastName: 'Cardoso',
                targetAuthorEmail: 'ana@clinica.com',
                targetDepartmentName: null,
                grantedByFirstName: 'Helena',
                grantedByLastName: 'Gestora',
                grantedByEmail: 'helena@clinica.com',
            };

            const limitMock = vi.fn().mockResolvedValueOnce([rawRow]);
            const whereMock = vi.fn(() => ({ limit: limitMock }));
            const leftJoin4 = vi.fn(() => ({ where: whereMock }));
            const leftJoin3 = vi.fn(() => ({ leftJoin: leftJoin4 }));
            const leftJoin2 = vi.fn(() => ({ leftJoin: leftJoin3 }));
            const leftJoin1 = vi.fn(() => ({ leftJoin: leftJoin2 }));
            const innerJoin = vi.fn(() => ({ leftJoin: leftJoin1 }));
            const fromMock = vi.fn(() => ({ innerJoin }));
            const txSelect = vi.fn(() => ({ from: fromMock }));
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            const view = await repository.findViewById(GRANT_ID, fakeTx);
            expect(txSelect).toHaveBeenCalledOnce();
            expect(selectMock).not.toHaveBeenCalled();
            expect(view).toMatchObject({
                id: GRANT_ID,
                scopeType: 'patient',
                targetType: 'author',
                grantee: { id: GRANTEE_ID, name: 'Bruno Mendes' },
                patient: { id: PATIENT_ID, displayName: 'Maria Silva' },
                targetAuthor: { id: AUTHOR_ID, name: 'Ana Cardoso' },
                grantedBy: { id: ADMIN_ID, name: 'Helena Gestora' },
            });
        });
    });

    describe('[method]: #deleteExpiredMatching & #findActiveMatching', () => {
        it('deve suportar escopo por paciente/global e alvos author/department dentro de tx', async () => {
            const returningDel = vi.fn().mockResolvedValueOnce([{ id: GRANT_ID }]);
            const whereDel = vi.fn(() => ({ returning: returningDel }));
            const txDelete = vi.fn(() => ({ where: whereDel }));
            const txLimit = vi.fn().mockResolvedValueOnce([]);
            const txWhereSelect = vi.fn(() => ({ limit: txLimit }));
            const txFromSelect = vi.fn(() => ({ where: txWhereSelect }));
            const txSelect = vi.fn(() => ({ from: txFromSelect }));
            const fakeTx = { delete: txDelete, select: txSelect } as unknown as TransactionClient;

            const authorCriteria: ClinicalEvolutionGrantKeyCriteria = {
                granteeUserId: GRANTEE_ID,
                patientId: PATIENT_ID,
                targetType: 'author',
                targetAuthorId: AUTHOR_ID,
                targetDepartmentId: null,
            };

            expect(await repository.deleteExpiredMatching(authorCriteria, fakeTx)).toBe(1);
            expect(txDelete).toHaveBeenCalledOnce();
            expect(await repository.findActiveMatching(authorCriteria, fakeTx)).toBeNull();
            expect(txLimit).toHaveBeenCalledWith(1);

            const globalDeptRecord = makeGrantRecord({
                patientId: null,
                targetType: 'department',
                targetAuthorId: null,
                targetDepartmentId: DEPT_ID,
            });
            const deptLimit = vi.fn().mockResolvedValueOnce([globalDeptRecord]);
            selectMock.mockReturnValueOnce({
                from: vi.fn(() => ({ where: vi.fn(() => ({ limit: deptLimit })) })),
            });

            const found = await repository.findActiveMatching({
                granteeUserId: GRANTEE_ID,
                patientId: null,
                targetType: 'department',
                targetAuthorId: null,
                targetDepartmentId: DEPT_ID,
            });
            expect(found).toEqual(globalDeptRecord);
        });
    });

    describe('[method]: #listGrants', () => {
        it('deve aplicar .limit() limitado entre 1 e 200 e respeitar includeExpired', async () => {
            const limitMock = vi.fn().mockResolvedValue([]);
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const whereMock = vi.fn(() => ({ orderBy: orderByMock }));
            const leftJoin4 = vi.fn(() => ({ where: whereMock }));
            const leftJoin3 = vi.fn(() => ({ leftJoin: leftJoin4 }));
            const leftJoin2 = vi.fn(() => ({ leftJoin: leftJoin3 }));
            const leftJoin1 = vi.fn(() => ({ leftJoin: leftJoin2 }));
            const innerJoin = vi.fn(() => ({ leftJoin: leftJoin1 }));
            const fromMock = vi.fn(() => ({ innerJoin }));
            selectMock.mockReturnValue({ from: fromMock });

            await repository.listGrants({ granteeUserId: GRANTEE_ID, includeExpired: false, limit: 50 });
            expect(limitMock).toHaveBeenLastCalledWith(50);

            await repository.listGrants({ includeExpired: true, limit: 999 });
            expect(limitMock).toHaveBeenLastCalledWith(200);
        });
    });

    describe('[method]: #transaction', () => {
        it('deve delegar callback para db.transaction', async () => {
            const fakeTx = {} as TransactionClient;
            transactionMock.mockImplementationOnce(async (cb: (tx: TransactionClient) => Promise<string>) => cb(fakeTx));

            expect(await repository.transaction(async () => 'ok')).toBe('ok');
            expect(transactionMock).toHaveBeenCalledOnce();
        });
    });
});
