import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPatientDocumentSchema } from '../documents/patient-documents.schemas';
import { PatientDocumentsService } from '../documents/patient-documents.service';
import { IPatientsRepository } from '../registration/patients.repository';
import { Patient } from '../registration/patients.types';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { IPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { InMemoryPatientDocumentsRepository } from './repositories/in-memory-patient-documents.repository';

const PATIENT_A_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_A_ID = '22222222-2222-4222-8222-222222222221';
const DOCTOR_B_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '22222222-2222-4222-8222-222222222229';
const DEPT_ID = '33333333-3333-4333-8333-333333333331';

describe('[UNIT TEST]: Módulo de Pacientes - PatientDocumentsService', () => {
    let documentsRepo: InMemoryPatientDocumentsRepository;
    let auditLogsRepo: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let departmentsById: Map<string, Department>;
    let usersById: Map<
        string,
        {
            id: string;
            firstName: string;
            lastName: string;
            professionalCouncilType?: string | null;
            professionalCouncilState?: string | null;
            professionalCouncilNumber?: string | null;
            professionalRqe?: string | null;
        }
    >;
    let patientsById: Map<string, Patient>;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let viewDedupeCache: IPatientViewDedupeCache;
    let service: PatientDocumentsService;

    beforeEach(() => {
        documentsRepo = new InMemoryPatientDocumentsRepository();
        auditLogsRepo = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepo);

        permissionsByUser = new Map([
            [DOCTOR_A_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
            [DOCTOR_B_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
            [ADMIN_ID, ['*']],
        ]);

        const now = new Date();
        departmentsById = new Map([
            [
                DEPT_ID,
                { id: DEPT_ID, name: 'Clínica Médica', description: null, hideInExternalMessages: false, createdById: null, updatedById: null, createdAt: now, updatedAt: now },
            ],
        ]);
        usersById = new Map([
            [DOCTOR_A_ID, { id: DOCTOR_A_ID, firstName: 'Ana', lastName: 'Cardoso' }],
            [DOCTOR_B_ID, { id: DOCTOR_B_ID, firstName: 'Bruno', lastName: 'Mendes' }],
            [ADMIN_ID, { id: ADMIN_ID, firstName: 'Carlos', lastName: 'Admin' }],
        ]);
        patientsById = new Map([
            [
                PATIENT_A_ID,
                {
                    id: PATIENT_A_ID,
                    fullName: 'Maria Silva',
                    socialName: null,
                    cpf: '12345678909',
                    birthDate: '1990-05-15',
                    biologicalSex: 'female',
                    genderIdentity: null,
                    genderIdentityOther: null,
                    maritalStatus: null,
                    isIncapable: false,
                    phone: '11999999999',
                    email: null,
                    emergencyContactName: null,
                    emergencyContactPhone: null,
                    zipCode: null,
                    street: null,
                    streetNumber: null,
                    neighborhood: null,
                    city: null,
                    state: null,
                    coverageType: 'particular',
                    insuranceName: null,
                    insuranceCardNumber: null,
                    insurancePlan: null,
                    occupation: null,
                    workplace: null,
                    administrativeNotes: null,
                    avatarUploadId: null,
                    spouseName: null,
                    spouseCpf: null,
                    spouseBirthDate: null,
                    spousePhone: null,
                    legalGuardianName: null,
                    legalGuardianRelationship: null,
                    legalGuardianCpf: null,
                    legalGuardianBirthDate: null,
                    legalGuardianPhone: null,
                    createdById: null,
                    updatedById: null,
                    createdAt: now,
                    updatedAt: now,
                },
            ],
        ]);

        timelineRecorder = { record: vi.fn().mockResolvedValue(undefined) };
        viewDedupeCache = { set: vi.fn().mockResolvedValue('OK') } as unknown as IPatientViewDedupeCache;

        const userPermissionsProvider: IUserPermissionsProvider = {
            getPermissions: async (userId: string) => permissionsByUser.get(userId) ?? [],
        } as unknown as IUserPermissionsProvider;
        const departmentsRepo = {
            findById: async (id: string) => departmentsById.get(id) ?? null,
        } as unknown as Pick<IDepartmentsRepository, 'findById'>;
        const usersRepo: Pick<IUsersRepository, 'findById'> = {
            findById: async (id: string) => (usersById.get(id) ?? null) as never,
        };
        const patientsRepo: Pick<IPatientsRepository, 'findById'> = {
            findById: async (id: string) => patientsById.get(id) ?? null,
        };

        service = new PatientDocumentsService(
            documentsRepo,
            patientsRepo,
            userPermissionsProvider,
            departmentsRepo,
            auditLogsService,
            viewDedupeCache,
            timelineRecorder as unknown as IPatientTimelineRecorder,
            usersRepo,
        );
    });

    it('deve criar os 4 tipos de documentos com título padrão, timeline e auditoria', async () => {
        const medCert = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'work_leave',
                daysOff: 3,
                startDate: '2026-12-16',
                cidCode: 'J06.9',
                includeCid: true,
                professionalCouncil: 'CRM-SP 123456',
                departmentId: DEPT_ID,
            }),
            DOCTOR_A_ID,
        );
        expect(medCert.title).toBe('Atestado Médico — 3 dias');
        expect(medCert.professional.name).toBe('Ana Cardoso');
        expect(medCert.professional.council).toBe('CRM-SP 123456');
        expect(medCert.department?.name).toBe('Clínica Médica');

        const prescription = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'prescription',
                prescriptionKind: 'simple',
                items: [
                    { medication: 'Dipirona 500mg', dosage: '500mg', frequency: '1 cp 6/6h se dor', duration: '5 dias' },
                    { medication: 'Amoxicilina 500mg', dosage: '500mg', frequency: '1 cp 8/8h', duration: '7 dias' },
                ],
            }),
            DOCTOR_A_ID,
        );
        expect(prescription.title).toBe('Receituário Simples (2 itens)');

        const attendance = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'attendance_declaration',
                attendanceDate: '2026-12-16',
                arrivalTime: '09:00',
                departureTime: '10:15',
                reason: 'Consulta médica',
            }),
            DOCTOR_A_ID,
        );
        expect(attendance.title).toBe('Declaração de Comparecimento');

        const companion = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'companion_declaration',
                companionName: 'João da Silva',
                companionRelationship: 'Cônjuge',
                attendanceDate: '2026-12-16',
                arrivalTime: '09:00',
                departureTime: '10:15',
            }),
            DOCTOR_A_ID,
        );
        expect(companion.title).toBe('Declaração de Acompanhamento — João da Silva');

        expect(timelineRecorder.record).toHaveBeenCalledTimes(4);
        expect(timelineRecorder.record).toHaveBeenLastCalledWith(
            expect.objectContaining({
                patientId: PATIENT_A_ID,
                category: 'document',
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_DOCUMENT_CREATED,
            }),
            expect.anything(),
        );
        expect(auditLogsRepo.items.filter((l) => l.action === AUDIT_ACTIONS.PATIENT_DOCUMENT_CREATED)).toHaveLength(4);
    });

    it('deve listar documentos com filtro por tipo, busca e countsByType', async () => {
        await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'work_leave',
                daysOff: 2,
                startDate: '2026-12-16',
            }),
            DOCTOR_A_ID,
        );
        await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'prescription',
                prescriptionKind: 'special_control',
                title: 'Receita Controle Especial - Ansiolítico',
                items: [{ medication: 'Clonazepam', dosage: '2mg', frequency: '1 cp à noite', duration: '30 dias' }],
            }),
            DOCTOR_A_ID,
        );

        const filteredType = await service.list(PATIENT_A_ID, DOCTOR_A_ID, { type: 'prescription', limit: 50 });
        expect(filteredType.documents).toHaveLength(1);
        expect(filteredType.meta.countsByType).toEqual({
            medical_certificate: 1,
            prescription: 1,
            attendance_declaration: 0,
            companion_declaration: 0,
        });

        const searched = await service.list(PATIENT_A_ID, DOCTOR_A_ID, { search: 'Ansiolítico', limit: 50 });
        expect(searched.documents).toHaveLength(1);
        expect(searched.documents[0].type).toBe('prescription');
    });

    it('deve registrar auditoria PATIENT_DOCUMENT_PRINTED ao imprimir documento', async () => {
        const created = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'attendance_declaration',
                attendanceDate: '2026-12-16',
                arrivalTime: '14:00',
                departureTime: '15:00',
            }),
            DOCTOR_A_ID,
        );

        const printable = await service.printOne(PATIENT_A_ID, created.id, DOCTOR_B_ID);
        expect(printable.id).toBe(created.id);
        expect(auditLogsRepo.items.some((l) => l.action === AUDIT_ACTIONS.PATIENT_DOCUMENT_PRINTED && l.entityId === created.id)).toBe(true);
    });

    it('deve restringir edição e exclusão ao emissor ou administrador', async () => {
        const created = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'school_leave',
                daysOff: 1,
                startDate: '2026-12-16',
            }),
            DOCTOR_A_ID,
        );

        await expect(
            service.update(
                PATIENT_A_ID,
                created.id,
                createPatientDocumentSchema.parse({
                    type: 'medical_certificate',
                    purpose: 'school_leave',
                    daysOff: 5,
                    startDate: '2026-12-16',
                }),
                DOCTOR_B_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(service.delete(PATIENT_A_ID, created.id, DOCTOR_B_ID)).rejects.toMatchObject({ statusCode: 403 });

        const updatedByAuthor = await service.update(
            PATIENT_A_ID,
            created.id,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'school_leave',
                daysOff: 4,
                startDate: '2026-12-16',
            }),
            DOCTOR_A_ID,
        );
        expect(updatedByAuthor.title).toBe('Atestado Médico — 4 dias');

        await service.delete(PATIENT_A_ID, created.id, ADMIN_ID);
        const remaining = await service.list(PATIENT_A_ID, ADMIN_ID, { limit: 50 });
        expect(remaining.documents).toHaveLength(0);
    });

    it('deve rejeitar includeCid=true sem cidCode e horário de saída menor que entrada no schema', () => {
        const cidResult = createPatientDocumentSchema.safeParse({
            type: 'medical_certificate',
            purpose: 'work_leave',
            daysOff: 2,
            startDate: '2026-12-16',
            includeCid: true,
        });
        expect(cidResult.success).toBe(false);

        const timeResult = createPatientDocumentSchema.safeParse({
            type: 'attendance_declaration',
            attendanceDate: '2026-12-16',
            arrivalTime: '11:00',
            departureTime: '10:00',
        });
        expect(timeResult.success).toBe(false);
    });

    it('deve resgatar automaticamente conselho, UF, número e RQE do cadastro do usuário quando não informado manualmente', async () => {
        usersById.set(DOCTOR_A_ID, {
            id: DOCTOR_A_ID,
            firstName: 'Ana',
            lastName: 'Cardoso',
            professionalCouncilType: 'CRM',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '123456',
            professionalRqe: '45678',
        });

        const doc = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'work_leave',
                daysOff: 2,
                startDate: '2026-12-16',
            }),
            DOCTOR_A_ID,
        );

        expect(doc.professional.council).toBe('CRM-SP 123456 · RQE 45678');
    });

    it('deve usar nome padrão do profissional quando o usuário ator não é encontrado no cadastro', async () => {
        const UNKNOWN_ACTOR_ID = '22222222-2222-4222-8222-2222222222ff';
        permissionsByUser.set(UNKNOWN_ACTOR_ID, ['patients:show', 'medical-records:show', 'medical-records:update']);

        const created = await service.create(
            PATIENT_A_ID,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'work_leave',
                daysOff: 2,
                startDate: '2026-12-16',
            }),
            UNKNOWN_ACTOR_ID,
        );

        expect(created.professional.name).toBe('Profissional da equipe');
        expect(timelineRecorder.record).toHaveBeenLastCalledWith(
            expect.objectContaining({
                actorId: UNKNOWN_ACTOR_ID,
                actorName: 'Profissional da equipe',
            }),
            expect.anything(),
        );

        const updated = await service.update(
            PATIENT_A_ID,
            created.id,
            createPatientDocumentSchema.parse({
                type: 'medical_certificate',
                purpose: 'work_leave',
                daysOff: 3,
                startDate: '2026-12-16',
            }),
            UNKNOWN_ACTOR_ID,
        );

        expect(updated.updatedBy?.name).toBe('Profissional da equipe');
    });
});
