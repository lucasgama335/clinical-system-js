import { AppError } from '@/common/exceptions/AppError';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientTimelineService } from '../timeline/patient-timeline.service';
import { IPatientAvatarUploadManager, IPatientViewDedupeCache, PatientsService } from '../registration/patients.service';
import { getCurrentPatientCommunicationConsentPolicy } from '../registration/patient-communication-consent.catalog';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { IPatientAccessLinkRepository, PatientAccessPolicy } from '../shared/patient-access-policy';
import { makeCreatePatientDTO, VALID_CPF_1, VALID_CPF_2, VALID_CPF_3 } from './factories/patients.factory';
import { InMemoryPatientTimelineRepository } from './repositories/in-memory-patient-timeline.repository';
import { InMemoryPatientsRepository } from './repositories/in-memory-patients.repository';

const CURRENT_WHATSAPP_CONSENT_VERSION = getCurrentPatientCommunicationConsentPolicy().version;
const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const AVATAR_UPLOAD_ID = '33333333-3333-4333-8333-333333333333';
const NEW_AVATAR_UPLOAD_ID = '44444444-4444-4444-8444-444444444444';
const PREVIOUS_AVATAR_UPLOAD_ID = '55555555-5555-4555-8555-555555555555';

interface AvatarUploadsMock {
    claimUpload: ReturnType<typeof vi.fn>;
    releaseUpload: ReturnType<typeof vi.fn>;
    deleteObjectAfterCommit: ReturnType<typeof vi.fn>;
}

function makeAvatarUploadsMock(): { uploadsService: AvatarUploadsMock; uploadsManager: IPatientAvatarUploadManager } {
    const uploadsService: AvatarUploadsMock = {
        claimUpload: vi.fn(async (params: { uploadId: string; actorId: string; ownerEntityId: string }) => ({
            id: params.uploadId,
            uploadedById: params.actorId,
            ownerEntityType: 'patient',
            ownerEntityId: params.ownerEntityId,
        })),
        releaseUpload: vi.fn(async (params: { uploadId: string }) => ({
            id: params.uploadId,
            storageDriver: 'local' as const,
            storageKey: `patient_avatar/2026/12/${params.uploadId}.png`,
        })),
        deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
    };

    return { uploadsService, uploadsManager: uploadsService as unknown as IPatientAvatarUploadManager };
}

describe('[UNIT TEST]: Módulo de Pacientes - Service', () => {
    let patientsRepository: InMemoryPatientsRepository;
    let timelineRepository: InMemoryPatientTimelineRepository;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let timelineService: PatientTimelineService;
    let patientsService: PatientsService;

    beforeEach(() => {
        patientsRepository = new InMemoryPatientsRepository();
        timelineRepository = new InMemoryPatientTimelineRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);

        const mockPermissionsProvider: IUserPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue(['patients:show']),
            invalidatePermissions: vi.fn(),
            invalidatePermissionsForUsers: vi.fn(),
            getAffectedUserIdsByDepartment: vi.fn(),
            getAffectedUserIdsByPermission: vi.fn(),
            invalidatePermissionsByDepartment: vi.fn(),
            invalidatePermissionsByPermission: vi.fn(),
        };

        timelineService = new PatientTimelineService(timelineRepository, patientsRepository, mockPermissionsProvider, auditLogsService);

        patientsService = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('[security]: fail-closed para actorId vazio', () => {
        it('deve lançar AppError 401 quando actorId vier vazio em show, create, update ou delete', async () => {
            const existing = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);

            await expect(patientsService.show(existing.id, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(patientsService.create(makeCreatePatientDTO(), '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(patientsService.update(existing.id, { city: 'Aracaju' }, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(patientsService.delete(existing.id, '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });
    });

    describe('[method]: #list', () => {
        it('deve retornar lista vazia e totalPages igual a 1 quando não houver pacientes cadastrados', async () => {
            const result = await patientsService.list(1, 20);

            expect(result).toEqual({
                patients: [],
                meta: {
                    page: 1,
                    limit: 20,
                    total: 0,
                    totalPages: 1,
                },
            });
        });

        it('LGPD: deve paginar corretamente, mascarar o CPF na listagem e omitir endereço, cônjuge, responsável e observações', async () => {
            vi.useFakeTimers();

            vi.setSystemTime(new Date('2026-06-01T10:00:00.000Z'));
            await patientsService.create(
                makeCreatePatientDTO({
                    fullName: 'Ana Beatriz Silva',
                    cpf: VALID_CPF_1,
                    street: 'Rua Principal',
                    administrativeNotes: 'Observação restrita',
                    spouseName: 'Carlos Silva',
                }),
                ACTOR_ID,
            );

            vi.setSystemTime(new Date('2026-06-02T10:00:00.000Z'));
            await patientsService.create(makeCreatePatientDTO({ fullName: 'Bruno Oliveira', cpf: VALID_CPF_2 }), ACTOR_ID);

            vi.setSystemTime(new Date('2026-06-03T10:00:00.000Z'));
            await patientsService.create(makeCreatePatientDTO({ fullName: 'Carla Mendes', cpf: VALID_CPF_3 }), ACTOR_ID);

            vi.useRealTimers();

            const page1 = await patientsService.list(1, 2);

            expect(page1.patients).toHaveLength(2);
            expect(page1.meta).toEqual({
                page: 1,
                limit: 2,
                total: 3,
                totalPages: 2,
            });
            expect(page1.patients[0].cpf).toBe('***.456.789-**');
            expect(page1.patients[1].cpf).toBe('***.444.777-**');
            expect(page1.patients[0]).not.toHaveProperty('administrativeNotes');
            expect(page1.patients[0]).not.toHaveProperty('street');
            expect(page1.patients[0]).not.toHaveProperty('spouseName');
            expect(page1.patients[0]).not.toHaveProperty('legalGuardianName');
        });

        it('deve filtrar por busca textual/numérica (nome, nome social, CPF completo/parcial, telefone, convênio) e coverageType', async () => {
            await patientsService.create(
                makeCreatePatientDTO({
                    fullName: 'João Pedro Almeida',
                    socialName: 'Pedro Social',
                    cpf: VALID_CPF_1,
                    phone: '79991112222',
                    coverageType: 'particular',
                }),
                ACTOR_ID,
            );
            await patientsService.create(
                makeCreatePatientDTO({
                    fullName: 'Mariana Costa',
                    cpf: VALID_CPF_2,
                    phone: '79998887777',
                    coverageType: 'convenio',
                    insuranceName: 'Unimed',
                    insuranceCardNumber: '123456789',
                }),
                ACTOR_ID,
            );

            expect((await patientsService.list(1, 20, { search: 'Pedro Social' })).patients).toHaveLength(1);
            expect((await patientsService.list(1, 20, { search: '529.982.247-25' })).patients).toHaveLength(1);
            expect((await patientsService.list(1, 20, { search: '982.247' })).patients).toHaveLength(0);
            expect((await patientsService.list(1, 20, { search: '(79) 99888-7777' })).patients).toHaveLength(1);
            expect((await patientsService.list(1, 20, { search: 'unimed' })).patients).toHaveLength(1);

            const convenioOnly = await patientsService.list(1, 20, { coverageType: 'convenio' });
            expect(convenioOnly.patients).toHaveLength(1);
            expect(convenioOnly.patients[0].fullName).toBe('Mariana Costa');
            expect(convenioOnly.patients[0].cpf).toBe('***.444.777-**');
        });

        it('deve filtrar por intervalo de datas de criação e recalcular totalPages', async () => {
            vi.useFakeTimers();

            vi.setSystemTime(new Date('2026-01-10T10:00:00.000Z'));
            await patientsService.create(makeCreatePatientDTO({ fullName: 'Paciente Janeiro' }), ACTOR_ID);

            vi.setSystemTime(new Date('2026-06-15T10:00:00.000Z'));
            await patientsService.create(makeCreatePatientDTO({ fullName: 'Paciente Junho' }), ACTOR_ID);

            vi.setSystemTime(new Date('2026-11-20T10:00:00.000Z'));
            await patientsService.create(makeCreatePatientDTO({ fullName: 'Paciente Novembro' }), ACTOR_ID);

            vi.useRealTimers();

            const filtered = await patientsService.list(1, 10, {
                startDate: new Date('2026-02-01T00:00:00.000Z'),
                endDate: new Date('2026-10-31T23:59:59.999Z'),
            });

            expect(filtered.patients).toHaveLength(1);
            expect(filtered.patients[0].fullName).toBe('Paciente Junho');
            expect(filtered.meta.totalPages).toBe(1);
        });
    });

    describe('[method]: #show', () => {
        it('deve lançar AppError 404 sem gravar auditoria quando o paciente não existir', async () => {
            await expect(patientsService.show(crypto.randomUUID(), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('LGPD: deve retornar o cadastro completo (com CPF integral) e registrar patient.viewed na auditoria', async () => {
            const created = await patientsService.create(
                makeCreatePatientDTO({
                    cpf: VALID_CPF_1,
                    street: 'Rua Principal',
                    administrativeNotes: 'Prefere sala no térreo',
                }),
                ACTOR_ID,
            );
            auditLogsRepository.items = [];

            const found = await patientsService.show(created.id, OTHER_ACTOR_ID);

            expect(found.id).toBe(created.id);
            expect(found.cpf).toBe(VALID_CPF_1);
            expect(found.street).toBe('Rua Principal');
            expect(found.administrativeNotes).toBe('Prefere sala no térreo');
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: OTHER_ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_VIEWED,
                status: 'success',
                entityType: 'patient',
                entityId: created.id,
                subjectId: created.id,
                metadata: null,
            });
        });

        it('AUDITORIA / PERFORMANCE: deve deduplicar patient.viewed por 30s por par (actorId, patientId) e operar fail-open se o Redis falhar', async () => {
            const seenKeys = new Set<string>();
            const dedupeCache: IPatientViewDedupeCache = {
                set: vi.fn(async (key: string) => {
                    if (seenKeys.has(key)) {
                        return null;
                    }
                    seenKeys.add(key);
                    return 'OK' as const;
                }),
            };

            const serviceWithDedupe = new PatientsService(patientsRepository, auditLogsService, dedupeCache, timelineService);
            const created = await serviceWithDedupe.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];

            await serviceWithDedupe.show(created.id, ACTOR_ID);
            expect(dedupeCache.set).toHaveBeenCalledWith(`audit:patient-viewed:${ACTOR_ID}:${created.id}`, '1', 'EX', 30, 'NX');
            expect(auditLogsRepository.items).toHaveLength(1);

            const secondRead = await serviceWithDedupe.show(created.id, ACTOR_ID);
            expect(secondRead.id).toBe(created.id);
            expect(auditLogsRepository.items).toHaveLength(1);

            await serviceWithDedupe.show(created.id, OTHER_ACTOR_ID);
            expect(auditLogsRepository.items).toHaveLength(2);

            vi.mocked(dedupeCache.set).mockRejectedValueOnce(new Error('Redis offline'));
            const failOpenRead = await serviceWithDedupe.show(created.id, ACTOR_ID);
            expect(failOpenRead.id).toBe(created.id);
            expect(auditLogsRepository.items).toHaveLength(3);
        });
    });

    describe('[method]: #create', () => {
        it('deve criar paciente particular limpando campos inaplicáveis, gravar evento patient.created na timeline e registrar auditoria sem PII', async () => {
            const created = await patientsService.create(
                makeCreatePatientDTO({
                    coverageType: 'particular',
                    insuranceName: 'Unimed',
                    insuranceCardNumber: '99999',
                    insurancePlan: 'Executivo',
                    genderIdentity: 'cisgender_woman',
                    genderIdentityOther: 'Texto residual',
                    spouseName: 'Carlos Souza',
                }),
                ACTOR_ID,
            );

            expect(created.id).toBeTypeOf('string');
            expect(created.createdById).toBe(ACTOR_ID);
            expect(created.updatedById).toBeNull();
            expect(created.insuranceName).toBeNull();
            expect(created.insuranceCardNumber).toBeNull();
            expect(created.insurancePlan).toBeNull();
            expect(created.genderIdentityOther).toBeNull();

            expect(created.whatsappOptIn).toBe(true);
            expect(created.whatsappConsentVersion).toBe(CURRENT_WHATSAPP_CONSENT_VERSION);
            expect(created.whatsappOptInById).toBe(ACTOR_ID);
            expect(created.whatsappOptInSource).toBe('reception');

            expect(timelineRepository.items).toHaveLength(2);
            expect(timelineRepository.items[0]).toMatchObject({
                patientId: created.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                title: 'Cadastro do paciente realizado',
                summary: 'Ficha aberta com atendimento particular.',
                entityType: 'patient',
                entityId: created.id,
                metadata: {
                    coverageType: 'particular',
                    hasLegalGuardian: false,
                    hasSpouse: true,
                },
            });
            expect(timelineRepository.items[1]).toMatchObject({
                patientId: created.id,
                actorId: ACTOR_ID,
                category: 'communication',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_OPT_IN,
                title: 'Consentimento para comunicações registrado',
                summary: `Aceite registrado na recepção (termo versão ${CURRENT_WHATSAPP_CONSENT_VERSION}).`,
                entityType: 'patient',
                entityId: created.id,
                metadata: { consentVersion: CURRENT_WHATSAPP_CONSENT_VERSION },
            });

            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_CREATED,
                entityType: 'patient',
                entityId: created.id,
                subjectId: created.id,
                metadata: {
                    coverageType: 'particular',
                    hasLegalGuardian: false,
                    hasSpouse: true,
                },
            });
            expect(auditLogsRepository.items[1]).toMatchObject({
                actorId: ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_WHATSAPP_OPT_IN,
                entityType: 'patient',
                entityId: created.id,
                subjectId: created.id,
                metadata: { consentVersion: CURRENT_WHATSAPP_CONSENT_VERSION, source: 'reception' },
            });
        });

        it('deve preservar genderIdentityOther quando genderIdentity for other e permitir cadastro com CPF duplicado', async () => {
            const first = await patientsService.create(
                makeCreatePatientDTO({
                    cpf: VALID_CPF_1,
                    genderIdentity: 'other',
                    genderIdentityOther: 'Gênero Fluido',
                }),
                ACTOR_ID,
            );
            const second = await patientsService.create(
                makeCreatePatientDTO({
                    fullName: 'Maria Clara Teste',
                    cpf: VALID_CPF_1,
                }),
                ACTOR_ID,
            );

            expect(first.genderIdentityOther).toBe('Gênero Fluido');
            expect(second.id).not.toBe(first.id);
            expect(second.cpf).toBe(VALID_CPF_1);
            expect(patientsRepository.items).toHaveLength(2);
        });

        it('deve criar paciente por convênio registrando operadora na timeline e lançar 400 se faltar insuranceName ou insuranceCardNumber', async () => {
            await expect(
                patientsService.create(
                    makeCreatePatientDTO({
                        coverageType: 'convenio',
                        insuranceName: null,
                        insuranceCardNumber: '12345',
                    }),
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 400,
                message: 'O nome do convênio é obrigatório para atendimentos por convênio.',
            });

            await expect(
                patientsService.create(
                    makeCreatePatientDTO({
                        coverageType: 'convenio',
                        insuranceName: 'SUS',
                        insuranceCardNumber: null,
                    }),
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 400,
                message: 'O número da carteirinha ou do Cartão SUS é obrigatório para atendimentos por convênio.',
            });

            const created = await patientsService.create(
                makeCreatePatientDTO({
                    coverageType: 'convenio',
                    insuranceName: 'SUS',
                    insuranceCardNumber: '700000000000000',
                    insurancePlan: 'Nacional',
                }),
                ACTOR_ID,
            );

            expect(created.coverageType).toBe('convenio');
            expect(created.insuranceName).toBe('SUS');
            expect(created.insuranceCardNumber).toBe('700000000000000');
            expect(created.insurancePlan).toBe('Nacional');
            expect(timelineRepository.items.find((item) => item.action === PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED)?.summary).toBe(
                'Ficha aberta com atendimento por convênio (SUS).',
            );
        });

        it('deve exigir responsável legal para menor de 18 anos ou paciente incapaz e registrar indicador na timeline e na auditoria', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            await expect(
                patientsService.create(
                    makeCreatePatientDTO({
                        birthDate: '2014-03-10',
                    }),
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 400 });

            await expect(
                patientsService.create(
                    makeCreatePatientDTO({
                        birthDate: '1990-01-01',
                        isIncapable: true,
                    }),
                    ACTOR_ID,
                ),
            ).rejects.toMatchObject({ statusCode: 400 });

            const createdMinor = await patientsService.create(
                makeCreatePatientDTO({
                    birthDate: '2014-03-10',
                    legalGuardianName: 'Fernanda Souza',
                    legalGuardianRelationship: 'Mãe',
                    legalGuardianPhone: '79999990000',
                }),
                ACTOR_ID,
            );

            expect(createdMinor.legalGuardianName).toBe('Fernanda Souza');
            expect(timelineRepository.items.find((item) => item.action === PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED)?.summary).toBe(
                'Ficha aberta com atendimento particular · com responsável legal.',
            );
            expect(auditLogsRepository.items.find((item) => item.action === AUDIT_ACTIONS.PATIENT_CREATED)?.metadata).toEqual({
                coverageType: 'particular',
                hasLegalGuardian: true,
                hasSpouse: false,
            });
        });

        it('TRANSACIONALIDADE: deve propagar erro se timelineRecorder.record ou auditLogger.record falhar ao criar paciente', async () => {
            const failingTimelineRecorder = {
                record: vi.fn().mockRejectedValue(new Error('Timeline write failed')),
            };
            const serviceWithFailingTimeline = new PatientsService(patientsRepository, auditLogsService, undefined, failingTimelineRecorder);

            await expect(serviceWithFailingTimeline.create(makeCreatePatientDTO(), ACTOR_ID)).rejects.toThrow('Timeline write failed');

            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit write failed')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new PatientsService(patientsRepository, failingAuditLogger, undefined, timelineService);

            await expect(serviceWithFailingAudit.create(makeCreatePatientDTO(), ACTOR_ID)).rejects.toThrow('Audit write failed');
        });
    });

    describe('[method]: #update', () => {
        it('deve lançar 400 para payload sem campos atualizáveis (inclusive contendo apenas expectedUpdatedAt) e 404 para paciente inexistente', async () => {
            await expect(patientsService.update(crypto.randomUUID(), {}, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Nenhum campo foi enviado para atualização.',
            });

            await expect(patientsService.update(crypto.randomUUID(), { expectedUpdatedAt: new Date('2026-12-15T15:00:00.000Z') }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Nenhum campo foi enviado para atualização.',
            });

            await expect(patientsService.update(crypto.randomUUID(), { city: 'Estância' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
        });

        it('IDEMPOTÊNCIA: não deve chamar update do repositório nem gravar auditoria ou timeline quando nenhum valor efetivamente mudar', async () => {
            const created = await patientsService.create(
                makeCreatePatientDTO({
                    fullName: 'Maria Clara Souza',
                    city: 'Estância',
                }),
                ACTOR_ID,
            );
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const spyRepoUpdate = vi.spyOn(patientsRepository, 'update');

            const result = await patientsService.update(
                created.id,
                {
                    fullName: 'Maria Clara Souza',
                    city: 'Estância',
                },
                OTHER_ACTOR_ID,
            );

            expect(result.id).toBe(created.id);
            expect(spyRepoUpdate).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });

        it('deve adquirir lock via findByIdForUpdate, gravar updatedById, registrar evento legível na timeline e auditar apenas os campos alterados', async () => {
            const created = await patientsService.create(makeCreatePatientDTO({ city: 'Estância', phone: '79995688563' }), ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const spyFindForUpdate = vi.spyOn(patientsRepository, 'findByIdForUpdate');

            const updated = await patientsService.update(
                created.id,
                {
                    expectedUpdatedAt: created.updatedAt,
                    city: 'Aracaju',
                    phone: '79991110000',
                },
                OTHER_ACTOR_ID,
            );

            expect(spyFindForUpdate).toHaveBeenCalledWith(created.id, expect.anything());
            expect(updated.city).toBe('Aracaju');
            expect(updated.phone).toBe('79991110000');
            expect(updated.updatedById).toBe(OTHER_ACTOR_ID);

            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0]).toMatchObject({
                patientId: created.id,
                actorId: OTHER_ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_UPDATED,
                title: 'Dados cadastrais atualizados',
                summary: 'Campos atualizados: Cidade, Telefone principal.',
                metadata: {
                    changedFields: ['city', 'phone'],
                },
            });

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: OTHER_ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_UPDATED,
                entityType: 'patient',
                entityId: created.id,
                subjectId: created.id,
                metadata: {
                    changedFields: ['city', 'phone'],
                },
            });
        });

        it('TIMELINE: deve resumir alterações acima de 4 campos com contagem restante sem expor valores PII', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            timelineRepository.items = [];

            await patientsService.update(
                created.id,
                {
                    city: 'Aracaju',
                    neighborhood: 'Jardins',
                    street: 'Avenida Beira Mar',
                    streetNumber: '500',
                    occupation: 'Enfermeira',
                    workplace: 'Hospital Regional',
                },
                OTHER_ACTOR_ID,
            );

            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0].summary).toBe('Campos atualizados: Cidade, Bairro, Logradouro, Número e mais 2 campos.');
            expect(timelineRepository.items[0].summary).not.toContain('Aracaju');
            expect(timelineRepository.items[0].summary).not.toContain('Hospital Regional');
        });

        it('CONCORRÊNCIA OTIMISTA (anti-Lost Update): deve retornar 409 Conflict se expectedUpdatedAt estiver defasado sem sobrescrever o registro, auditar ou gravar timeline', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            const created = await patientsService.create(makeCreatePatientDTO({ city: 'Estância' }), ACTOR_ID);
            const staleUpdatedAt = new Date(created.updatedAt);

            vi.setSystemTime(new Date('2026-12-15T15:00:05.000Z'));
            const firstUpdate = await patientsService.update(
                created.id,
                {
                    expectedUpdatedAt: staleUpdatedAt,
                    city: 'Aracaju',
                },
                ACTOR_ID,
            );
            expect(firstUpdate.city).toBe('Aracaju');

            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const spyRepoUpdate = vi.spyOn(patientsRepository, 'update');

            await expect(
                patientsService.update(
                    created.id,
                    {
                        expectedUpdatedAt: staleUpdatedAt,
                        city: 'Lagarto',
                    },
                    OTHER_ACTOR_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 409,
                message: 'Este cadastro foi alterado por outro usuário enquanto você editava. Recarregue os dados e tente novamente.',
            });

            expect(spyRepoUpdate).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
            expect((await patientsRepository.findById(created.id))?.city).toBe('Aracaju');
        });

        it('CONCORRÊNCIA (TOCTOU sob FOR UPDATE): dois PATCHes parciais simultâneos não podem deixar um menor de 18 anos sem responsável legal', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            const adultWithGuardian = await patientsService.create(
                makeCreatePatientDTO({
                    birthDate: '1990-05-10',
                    legalGuardianName: 'Fernanda Souza',
                    legalGuardianRelationship: 'Mãe',
                    legalGuardianPhone: '79999990000',
                }),
                ACTOR_ID,
            );

            const [resA, resB] = await Promise.allSettled([
                patientsService.update(adultWithGuardian.id, { birthDate: '2015-01-10' }, ACTOR_ID),
                patientsService.update(adultWithGuardian.id, { legalGuardianPhone: null }, OTHER_ACTOR_ID),
            ]);

            expect(resA.status).toBe('fulfilled');
            expect(resB.status).toBe('rejected');
            if (resB.status === 'rejected') {
                expect(resB.reason).toMatchObject({
                    statusCode: 400,
                    message: 'O telefone do responsável legal é obrigatório.',
                });
            }

            const persisted = await patientsRepository.findById(adultWithGuardian.id);
            expect(persisted?.birthDate).toBe('2015-01-10');
            expect(persisted?.legalGuardianPhone).toBe('79999990000');
        });

        it('deve limpar campos de convênio ao mudar de convenio para particular e limpar genderIdentityOther ao trocar genderIdentity', async () => {
            const created = await patientsService.create(
                makeCreatePatientDTO({
                    coverageType: 'convenio',
                    insuranceName: 'Unimed',
                    insuranceCardNumber: '123456',
                    insurancePlan: 'Nacional',
                    genderIdentity: 'other',
                    genderIdentityOther: 'Fluido',
                }),
                ACTOR_ID,
            );

            const updated = await patientsService.update(
                created.id,
                {
                    coverageType: 'particular',
                    genderIdentity: 'non_binary',
                },
                OTHER_ACTOR_ID,
            );

            expect(updated.coverageType).toBe('particular');
            expect(updated.insuranceName).toBeNull();
            expect(updated.insuranceCardNumber).toBeNull();
            expect(updated.insurancePlan).toBeNull();
            expect(updated.genderIdentity).toBe('non_binary');
            expect(updated.genderIdentityOther).toBeNull();
        });

        it('REGRAS DE DOMÍNIO (PATCH parcial): deve bloquear transições que deixem o registro inválido e permitir edição de outros campos quando invariantes já estão satisfeitas', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            const adultParticular = await patientsService.create(
                makeCreatePatientDTO({
                    birthDate: '1990-05-10',
                    coverageType: 'particular',
                }),
                ACTOR_ID,
            );

            await expect(patientsService.update(adultParticular.id, { coverageType: 'convenio' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'O nome do convênio é obrigatório para atendimentos por convênio.',
            });

            await expect(patientsService.update(adultParticular.id, { birthDate: '2015-01-10' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'O nome completo do responsável legal é obrigatório para menores de 18 anos ou pacientes incapazes.',
            });

            await expect(patientsService.update(adultParticular.id, { isIncapable: true }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
            });

            const minor = await patientsService.create(
                makeCreatePatientDTO({
                    birthDate: '2015-01-10',
                    legalGuardianName: 'Fernanda Souza',
                    legalGuardianRelationship: 'Mãe',
                    legalGuardianPhone: '79999990000',
                }),
                ACTOR_ID,
            );

            await expect(patientsService.update(minor.id, { legalGuardianPhone: null }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 400,
                message: 'O telefone do responsável legal é obrigatório.',
            });

            const minorUpdated = await patientsService.update(minor.id, { city: 'Estância' }, ACTOR_ID);
            expect(minorUpdated.city).toBe('Estância');
        });

        it('deve lançar 404 se o registro for excluído concorrentemente antes do update retornar', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            vi.spyOn(patientsRepository, 'update').mockResolvedValueOnce(null);

            await expect(patientsService.update(created.id, { city: 'Aracaju' }, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
        });

        it('TRANSACIONALIDADE: deve propagar erro se auditLogger.record ou timelineRecorder.record falhar ao atualizar paciente', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);

            const failingTimelineRecorder = {
                record: vi.fn().mockRejectedValue(new Error('Timeline update failure')),
            };
            const serviceWithFailingTimeline = new PatientsService(patientsRepository, auditLogsService, undefined, failingTimelineRecorder);

            await expect(serviceWithFailingTimeline.update(created.id, { city: 'Aracaju' }, ACTOR_ID)).rejects.toThrow('Timeline update failure');

            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit update failure')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new PatientsService(patientsRepository, failingAuditLogger, undefined, timelineService);

            await expect(serviceWithFailingAudit.update(created.id, { city: 'Aracaju' }, ACTOR_ID)).rejects.toThrow('Audit update failure');
        });
    });

    describe('[method]: #delete', () => {
        it('deve lançar AppError 404 sem gravar auditoria quando o paciente não existir', async () => {
            await expect(patientsService.delete(crypto.randomUUID(), ACTOR_ID)).rejects.toBeInstanceOf(AppError);
            await expect(patientsService.delete(crypto.randomUUID(), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('deve excluir o paciente, registrar patient.deleted e torná-lo indisponível para consulta', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];

            await patientsService.delete(created.id, OTHER_ACTOR_ID);

            expect(await patientsRepository.findById(created.id)).toBeNull();
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: OTHER_ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_DELETED,
                entityType: 'patient',
                entityId: created.id,
                subjectId: created.id,
            });

            await expect(patientsService.show(created.id, OTHER_ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
            });
        });

        it('CONCORRÊNCIA: duas exclusões simultâneas do mesmo paciente devem concluir uma com sucesso, falhar a outra com 404 e auditar apenas uma vez', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];

            const results = await Promise.allSettled([patientsService.delete(created.id, ACTOR_ID), patientsService.delete(created.id, OTHER_ACTOR_ID)]);

            const fulfilled = results.filter((r) => r.status === 'fulfilled');
            const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

            expect(fulfilled).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            expect(rejected[0].reason).toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(auditLogsRepository.items).toHaveLength(1);
        });

        it('deve bloquear exclusão com AppError 409 quando o paciente possuir prontuário clínico vinculado', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            patientsRepository.clinicalRecordPatientIds.add(created.id);
            auditLogsRepository.items = [];

            await expect(patientsService.delete(created.id, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 409,
            });
            expect(await patientsRepository.findById(created.id)).not.toBeNull();
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('deve liberar o upload do avatar dentro da transação e remover o objeto somente após commit', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            const deleteSpy = vi.spyOn(patientsRepository, 'delete');

            await service.delete(created.id, OTHER_ACTOR_ID);

            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: created.id,
                },
                expect.anything(),
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(expect.objectContaining({ id: AVATAR_UPLOAD_ID, storageDriver: 'local' }));
            expect(uploadsService.deleteObjectAfterCommit.mock.invocationCallOrder[0]).toBeGreaterThan(deleteSpy.mock.invocationCallOrder[0]);
            expect(await patientsRepository.findById(created.id)).toBeNull();
            expect(auditLogsRepository.items.some((entry) => entry.action === AUDIT_ACTIONS.PATIENT_DELETED)).toBe(true);
        });

        it('deve remover somente após commit com null quando paciente excluído não possuir avatar', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];

            await service.delete(created.id, ACTOR_ID);

            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(await patientsRepository.findById(created.id)).toBeNull();
        });

        it('deve fazer rollback mantendo o paciente quando releaseUpload falhar durante exclusão', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            uploadsService.releaseUpload.mockRejectedValueOnce(new Error('release failed'));

            await expect(service.delete(created.id, ACTOR_ID)).rejects.toThrow('release failed');

            expect(await patientsRepository.findById(created.id)).toMatchObject({ id: created.id, avatarUploadId: AVATAR_UPLOAD_ID });
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
        });
    });

    describe('[method]: #setAvatar', () => {
        it('deve exigir actorId válido, uploadsService configurado e acesso ao paciente antes de reivindicar o upload', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);

            await expect(patientsService.setAvatar(created.id, AVATAR_UPLOAD_ID, '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(patientsService.setAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });

            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const policy = new PatientAccessPolicy(
                { getPermissions: vi.fn().mockResolvedValue([]) } as unknown as IUserPermissionsProvider,
                {
                    hasDirectLinkToPatient: vi.fn().mockResolvedValue(false),
                    hasAnyAccessiblePatient: vi.fn().mockResolvedValue(false),
                } satisfies IPatientAccessLinkRepository,
                undefined,
                auditLogsService,
            );
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, policy, uploadsManager);
            auditLogsRepository.items = [];

            await expect(service.setAvatar(created.id, AVATAR_UPLOAD_ID, OTHER_ACTOR_ID)).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Você não possui vínculo assistencial nem autorização ativa para acessar o prontuário deste paciente.',
            });

            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toContainEqual(
                expect.objectContaining({
                    actorId: OTHER_ACTOR_ID,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient',
                    entityId: created.id,
                    metadata: expect.objectContaining({
                        reason: 'patient_record_access_denied',
                        attemptedOperation: 'patient_avatar_update',
                    }),
                }),
            );
        });

        it('deve lançar 404 sem reivindicar upload quando o paciente não existir', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);

            await expect(service.setAvatar(crypto.randomUUID(), AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });

        it('deve ser no-op quando o mesmo upload já for o avatar atual do paciente', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const updateSpy = vi.spyOn(patientsRepository, 'updateAvatar');

            const result = await service.setAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID);

            expect(result.avatarUploadId).toBe(AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${AVATAR_UPLOAD_ID}/content`);
            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });

        it('deve reivindicar upload, atualizar avatar sem anterior, gravar timeline/auditoria e retornar avatarUrl', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];

            const result = await service.setAvatar(created.id, AVATAR_UPLOAD_ID, OTHER_ACTOR_ID);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: AVATAR_UPLOAD_ID,
                    actorId: OTHER_ACTOR_ID,
                    expectedPurpose: 'patient_avatar',
                    ownerEntityType: 'patient',
                    ownerEntityId: created.id,
                },
                expect.anything(),
            );
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(result.avatarUploadId).toBe(AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${AVATAR_UPLOAD_ID}/content`);
            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: AVATAR_UPLOAD_ID, updatedById: OTHER_ACTOR_ID });
            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0]).toMatchObject({
                patientId: created.id,
                actorId: OTHER_ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_AVATAR_UPDATED,
                title: 'Foto do paciente adicionada',
                summary: 'Uma foto de identificação foi adicionada ao cadastro do paciente.',
                entityType: 'patient',
                entityId: created.id,
                metadata: { avatarUploadId: AVATAR_UPLOAD_ID, replacedPrevious: false },
            });
            expect(auditLogsRepository.items).toContainEqual(
                expect.objectContaining({
                    actorId: OTHER_ACTOR_ID,
                    action: AUDIT_ACTIONS.PATIENT_AVATAR_UPDATED,
                    entityType: 'patient',
                    entityId: created.id,
                    subjectId: created.id,
                    metadata: { avatarUploadId: AVATAR_UPLOAD_ID, replacedPrevious: false },
                }),
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
        });

        it('deve substituir avatar anterior liberando o upload antigo e remover o objeto somente após commit', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];

            const result = await service.setAvatar(created.id, NEW_AVATAR_UPLOAD_ID, ACTOR_ID);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: NEW_AVATAR_UPLOAD_ID,
                    actorId: ACTOR_ID,
                    expectedPurpose: 'patient_avatar',
                    ownerEntityType: 'patient',
                    ownerEntityId: created.id,
                },
                expect.anything(),
            );
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: created.id,
                },
                expect.anything(),
            );
            expect(result.avatarUploadId).toBe(NEW_AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${NEW_AVATAR_UPLOAD_ID}/content`);
            expect(timelineRepository.items[0]).toMatchObject({
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_AVATAR_UPDATED,
                title: 'Foto do paciente atualizada',
                summary: 'A foto de identificação do paciente foi substituída.',
                metadata: { avatarUploadId: NEW_AVATAR_UPLOAD_ID, replacedPrevious: true },
            });
            expect(auditLogsRepository.items).toContainEqual(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.PATIENT_AVATAR_UPDATED,
                    metadata: { avatarUploadId: NEW_AVATAR_UPLOAD_ID, replacedPrevious: true },
                }),
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: PREVIOUS_AVATAR_UPLOAD_ID,
                    storageDriver: 'local',
                    storageKey: `patient_avatar/2026/12/${PREVIOUS_AVATAR_UPLOAD_ID}.png`,
                }),
            );
        });

        it('deve propagar erro de claim mantendo o avatar anterior sem liberar, auditar ou remover objeto', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const claimError = new AppError('Upload inválido.', 400, 'UPLOAD_CLAIM_FAILED');
            uploadsService.claimUpload.mockRejectedValueOnce(claimError);

            await expect(service.setAvatar(created.id, NEW_AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toBe(claimError);

            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });

        it('deve lançar 404 quando updateAvatar não encontrar o paciente após o claim', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            vi.spyOn(patientsRepository, 'updateAvatar').mockResolvedValueOnce(null);

            await expect(service.setAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogsRepository.items.some((entry) => entry.action === AUDIT_ACTIONS.PATIENT_AVATAR_UPDATED)).toBe(false);
        });

        it('deve fazer rollback do avatar anterior quando releaseUpload falhar na substituição', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            uploadsService.releaseUpload.mockRejectedValueOnce(new Error('release failed'));

            await expect(service.setAvatar(created.id, NEW_AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toThrow('release failed');

            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID });
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });

        it('deve propagar erro de auditoria sem remover objeto após commit e reverter a transação', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            const auditError = new Error('audit down');
            vi.spyOn(auditLogsService, 'record').mockRejectedValueOnce(auditError);

            await expect(service.setAvatar(created.id, AVATAR_UPLOAD_ID, ACTOR_ID)).rejects.toBe(auditError);

            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: null });
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #removeAvatar', () => {
        it('deve exigir actorId válido, uploadsService configurado e acesso ao paciente', async () => {
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);

            await expect(patientsService.removeAvatar(created.id, '')).rejects.toMatchObject({ statusCode: 401 });
            await expect(patientsService.removeAvatar(created.id, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });

            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const policy = new PatientAccessPolicy(
                { getPermissions: vi.fn().mockResolvedValue([]) } as unknown as IUserPermissionsProvider,
                {
                    hasDirectLinkToPatient: vi.fn().mockResolvedValue(false),
                    hasAnyAccessiblePatient: vi.fn().mockResolvedValue(false),
                } satisfies IPatientAccessLinkRepository,
                undefined,
                auditLogsService,
            );
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, policy, uploadsManager);
            auditLogsRepository.items = [];

            await expect(service.removeAvatar(created.id, OTHER_ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });

            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toContainEqual(
                expect.objectContaining({
                    actorId: OTHER_ACTOR_ID,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    metadata: expect.objectContaining({ attemptedOperation: 'patient_avatar_remove' }),
                }),
            );
        });

        it('deve lançar 404 quando o paciente não existir', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);

            await expect(service.removeAvatar(crypto.randomUUID(), ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });

        it('deve ser no-op quando o paciente não possuir avatar', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            const updateSpy = vi.spyOn(patientsRepository, 'updateAvatar');

            const result = await service.removeAvatar(created.id, ACTOR_ID);

            expect(result.avatarUploadId).toBeNull();
            expect(result.avatarUrl).toBeNull();
            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });

        it('deve remover avatar, liberar upload, gravar timeline/auditoria e remover objeto após commit', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];

            const result = await service.removeAvatar(created.id, OTHER_ACTOR_ID);

            expect(result.avatarUploadId).toBeNull();
            expect(result.avatarUrl).toBeNull();
            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: null, updatedById: OTHER_ACTOR_ID });
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'patient',
                    expectedOwnerEntityId: created.id,
                },
                expect.anything(),
            );
            expect(timelineRepository.items[0]).toMatchObject({
                patientId: created.id,
                actorId: OTHER_ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_AVATAR_REMOVED,
                title: 'Foto do paciente removida',
                summary: 'A foto de identificação foi removida do cadastro do paciente.',
                entityType: 'patient',
                entityId: created.id,
                metadata: { previousAvatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID },
            });
            expect(auditLogsRepository.items).toContainEqual(
                expect.objectContaining({
                    actorId: OTHER_ACTOR_ID,
                    action: AUDIT_ACTIONS.PATIENT_AVATAR_REMOVED,
                    entityType: 'patient',
                    entityId: created.id,
                    subjectId: created.id,
                    metadata: { previousAvatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID },
                }),
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: PREVIOUS_AVATAR_UPLOAD_ID,
                    storageDriver: 'local',
                    storageKey: `patient_avatar/2026/12/${PREVIOUS_AVATAR_UPLOAD_ID}.png`,
                }),
            );
        });

        it('deve lançar 404 quando updateAvatar não encontrar o paciente na remoção', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            vi.spyOn(patientsRepository, 'updateAvatar').mockResolvedValueOnce(null);

            await expect(service.removeAvatar(created.id, ACTOR_ID)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });

        it('deve fazer rollback mantendo avatar anterior quando releaseUpload falhar na remoção', async () => {
            const { uploadsService, uploadsManager } = makeAvatarUploadsMock();
            const service = new PatientsService(patientsRepository, auditLogsService, undefined, timelineService, undefined, uploadsManager);
            const created = await patientsService.create(makeCreatePatientDTO(), ACTOR_ID);
            await patientsRepository.updateAvatar(created.id, PREVIOUS_AVATAR_UPLOAD_ID, ACTOR_ID);
            auditLogsRepository.items = [];
            timelineRepository.items = [];
            uploadsService.releaseUpload.mockRejectedValueOnce(new Error('release failed'));

            await expect(service.removeAvatar(created.id, ACTOR_ID)).rejects.toThrow('release failed');

            expect(await patientsRepository.findById(created.id)).toMatchObject({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID });
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
            expect(timelineRepository.items).toHaveLength(0);
        });
    });
});
