import crypto from 'node:crypto';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { PatientClinicalEvolutionView } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.types';
import type { PatientDocumentItem } from '@/modules/patients/documents/patient-documents.types';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { UploadRecord } from '@/modules/uploads/types/uploads.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IWhatsappOutboxRepository } from '@/modules/whatsapp/repositories/whatsapp-outbox.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IAutentiqueClient } from '../autentique/autentique.client';
import { DocumentSignatureService, parseAutentiqueWebhookPayload, verifyAutentiqueWebhookSignature } from '../document-signatures.service';
import type { AutentiqueDocumentPayload } from '../document-signatures.types';
import { InMemoryDocumentSignaturesRepository } from './repositories/in-memory-document-signatures.repository';

vi.mock('@/modules/whatsapp/providers/whatsapp-payload.crypto', () => ({
    encryptWhatsappPayload: (payload: { phone: string; text: string }) => JSON.stringify(payload),
}));

const PATIENT_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222';
const DOCUMENT_ID = '33333333-3333-4333-8333-333333333333';
const EVOLUTION_ID = '44444444-4444-4444-8444-444444444444';
const WEBHOOK_SECRET = 'test-webhook-secret-1234567890';

function makePatient(overrides: Partial<Patient> = {}): Patient {
    const now = new Date();
    return {
        id: PATIENT_ID,
        fullName: 'Maria Silva',
        socialName: null,
        cpf: '12345678909',
        birthDate: '1990-05-15',
        biologicalSex: 'female',
        phone: '11999999999',
        email: null,
        isIncapable: false,
        legalGuardianName: null,
        legalGuardianPhone: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    } as Patient;
}

function makeDocument(overrides: Partial<PatientDocumentItem> = {}): PatientDocumentItem {
    const now = new Date();
    return {
        id: DOCUMENT_ID,
        patientId: PATIENT_ID,
        type: 'prescription',
        title: 'Receituário Simples (1 item)',
        issuedAt: now,
        professional: { id: DOCTOR_ID, name: 'Dra. Ana Cardoso', council: 'CRM-SP 12345' },
        department: null,
        payload: {
            prescriptionKind: 'simple',
            items: [{ medication: 'Dipirona', dosage: '500 mg', route: null, frequency: '8/8h', duration: '3 dias', quantity: null, instructions: null }],
            generalInstructions: null,
        },
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

function makeEvolution(): PatientClinicalEvolutionView {
    const now = new Date();
    return {
        id: EVOLUTION_ID,
        patientId: PATIENT_ID,
        consultationType: 'consultation',
        occurredAt: now,
        chiefComplaint: 'Dor de cabeça',
        subjective: 'Refere cefaleia há 2 dias.',
        objective: 'Bom estado geral.',
        assessment: 'Cefaleia tensional.',
        plan: 'Hidratação e analgésico.',
        diagnoses: [],
        vitalSigns: null,
        author: { id: DOCTOR_ID, name: 'Dra. Ana Cardoso' },
        department: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
    };
}

function makeSignedDocumentPayload(): AutentiqueDocumentPayload {
    return {
        id: 'autentique-doc-1',
        name: 'Receituário Simples (1 item)',
        sandbox: true,
        files: {
            original: 'https://storage.googleapis.com/original.pdf',
            signed: 'https://api.autentique.com.br/documentos/1/assinado.pdf',
            certified: 'https://api.autentique.com.br/documentos/1/certificado.pdf',
            pades: null,
        },
        signatures: [
            {
                publicId: 'sig-public-1',
                name: 'Dra. Ana Cardoso',
                email: null,
                shortLink: 'https://assina.ae/abc',
                signedAt: new Date('2026-12-21T12:00:00Z'),
                rejectedAt: null,
                viewedAt: null,
                rejectionReason: null,
            },
        ],
    };
}

describe('[UNIT TEST]: DocumentSignatureService', () => {
    let repository: InMemoryDocumentSignaturesRepository;
    let service: DocumentSignatureService;
    let document: PatientDocumentItem;
    let evolution: PatientClinicalEvolutionView;
    let patient: Patient;
    let autentique: {
        isConfigured: ReturnType<typeof vi.fn>;
        createDocument: ReturnType<typeof vi.fn>;
        createLinkToSignature: ReturnType<typeof vi.fn>;
        getDocument: ReturnType<typeof vi.fn>;
        deleteDocument: ReturnType<typeof vi.fn>;
        downloadFile: ReturnType<typeof vi.fn>;
    };
    let storeGeneratedFile: ReturnType<typeof vi.fn>;
    let claimUpload: ReturnType<typeof vi.fn>;
    let enqueue: ReturnType<typeof vi.fn>;
    let getSession: ReturnType<typeof vi.fn>;
    let auditRecord: ReturnType<typeof vi.fn>;
    let timelineRecord: ReturnType<typeof vi.fn>;
    let uploadCounter: number;

    beforeEach(() => {
        repository = new InMemoryDocumentSignaturesRepository();
        document = makeDocument();
        evolution = makeEvolution();
        patient = makePatient();
        uploadCounter = 100;

        autentique = {
            isConfigured: vi.fn(() => true),
            createDocument: vi.fn(async () => ({
                id: 'autentique-doc-1',
                signatures: [
                    {
                        publicId: 'sig-public-1',
                        name: 'Dra. Ana Cardoso',
                        email: null,
                        shortLink: 'https://assina.ae/abc',
                        signedAt: null,
                        rejectedAt: null,
                        viewedAt: null,
                        rejectionReason: null,
                    },
                ],
            })),
            createLinkToSignature: vi.fn(async () => 'https://assina.ae/gerado'),
            getDocument: vi.fn(async () => makeSignedDocumentPayload()),
            deleteDocument: vi.fn(async () => undefined),
            downloadFile: vi.fn(async () => Buffer.from('%PDF-signed')),
        };
        storeGeneratedFile = vi.fn(async () => ({ id: `upload-${uploadCounter++}` }) as UploadRecord);
        claimUpload = vi.fn(async () => ({ id: `claimed-${uploadCounter++}`, originalFilename: 'assinado.pdf', mimeType: 'application/pdf', sizeBytes: 100 }) as UploadRecord);
        enqueue = vi.fn(async () => ({ id: crypto.randomUUID(), status: 'pending', scheduledFor: new Date() }));
        getSession = vi.fn(async () => ({
            status: 'ready',
            desiredState: 'running',
            connectedPhoneLast4: '1234',
        }));
        auditRecord = vi.fn(async () => undefined);
        timelineRecord = vi.fn(async () => undefined);

        const permissions: Record<string, string[]> = {
            [DOCTOR_ID]: ['medical-records:show', 'medical-records:update', 'clinical-evolutions:show', 'clinical-evolutions:update', 'people:show', 'budgets:show', 'budgets:manage'],
        };
        const userPermissionsProvider = {
            getPermissions: async (actorId: string) => permissions[actorId] ?? [],
        } as unknown as IUserPermissionsProvider;
        const usersRepository = {
            findById: async (id: string) =>
                id === DOCTOR_ID
                    ? ({
                          id: DOCTOR_ID,
                          firstName: 'Ana',
                          lastName: 'Cardoso',
                          phone: '11988887777',
                          professionalCouncilType: 'CRM',
                          professionalCouncilState: 'SP',
                          professionalCouncilNumber: '12345',
                      } as never)
                    : null,
        } as Pick<IUsersRepository, 'findById'>;

        service = new DocumentSignatureService({
            repository,
            documentsRepository: { findById: async (_patientId, id) => (id === DOCUMENT_ID ? document : null) },
            evolutionsRepository: { findByIdAndPatientId: async (id) => (id === EVOLUTION_ID ? evolution : null) },
            patientsRepository: { findById: async (id) => (id === PATIENT_ID ? patient : null) },
            usersRepository,
            userPermissionsProvider,
            auditLogger: { recordBestEffort: auditRecord, record: vi.fn(async () => undefined) } as IAuditLogger,
            timelineRecorder: { record: timelineRecord } as unknown as IPatientTimelineRecorder,
            uploadsService: { storeGeneratedFile, claimUpload } as never,
            autentiqueClient: autentique as unknown as IAutentiqueClient,
            outboxRepository: { enqueue } as unknown as Pick<IWhatsappOutboxRepository, 'enqueue'>,
            sessionsRepository: { getOrCreateDefault: getSession } as never,
            sandbox: true,
            webhookSecret: WEBHOOK_SECRET,
            now: () => new Date('2026-12-21T12:00:00Z'),
        });
    });

    it('cria solicitação de receita simples com PDF, link da Autentique e WhatsApp transacional', async () => {
        const summary = await service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID);

        expect(summary.status).toBe('pending');
        expect(summary.method).toBe('autentique');
        expect(summary.autentiqueSandbox).toBe(true);
        expect(summary.signers).toHaveLength(1);
        expect(summary.signers[0]).toMatchObject({
            role: 'professional',
            name: 'Ana Cardoso',
            status: 'pending',
            signatureUrl: 'https://assina.ae/abc',
        });
        expect(summary.signers[0]?.sentAt).not.toBeNull();
        expect(storeGeneratedFile).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'document_signature_file', mimeType: 'application/pdf' }));
        expect(autentique.createDocument).toHaveBeenCalledWith(
            expect.objectContaining({
                sandbox: true,
                signers: [{ name: 'Ana Cardoso' }],
            }),
        );
        expect(enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                recipientType: 'signature_professional',
                category: 'alert',
                patientId: PATIENT_ID,
            }),
        );
        expect(auditRecord).toHaveBeenCalledWith(expect.objectContaining({ action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_REQUESTED }));
        expect(timelineRecord).toHaveBeenCalledWith(expect.objectContaining({ action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_REQUESTED }));
    });

    it('quando não há número ativo no sistema, não enfileira e retorna links wa.me', async () => {
        getSession.mockResolvedValue({
            status: 'disconnected',
            desiredState: 'logged_out',
            connectedPhoneLast4: null,
        });

        const summary = await service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID);

        expect(enqueue).not.toHaveBeenCalled();
        expect(summary.whatsappDeliveryMode).toBe('wa_me');
        expect(summary.lastError).toBeNull();
        expect(summary.signers[0]?.sentAt).toBeNull();
        expect(summary.signers[0]?.waMeUrl).toMatch(/^https:\/\/wa\.me\/5511\d+\?text=/);
        expect(decodeURIComponent(summary.signers[0]?.waMeUrl ?? '')).toContain('https://assina.ae/abc');
    });

    it('permite solicitar assinatura do atestado apenas pelo profissional e bloqueia receituário de controle especial', async () => {
        document = makeDocument({
            type: 'prescription',
            payload: { prescriptionKind: 'special_control', items: [], generalInstructions: null },
        });
        await expect(service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID)).rejects.toMatchObject({ statusCode: 400, code: 'DOCUMENT_NOT_ELIGIBLE' });
        expect(autentique.createDocument).not.toHaveBeenCalled();

        patient = makePatient({ birthDate: '2015-01-01', isIncapable: true, legalGuardianName: null, legalGuardianPhone: null, phone: '' });
        document = makeDocument({
            type: 'medical_certificate',
            title: 'Atestado Médico — 3 dias',
            payload: {
                purpose: 'work_leave',
                daysOff: 3,
                startDate: '2026-12-21',
                cidCode: 'J06.9',
                includeCid: true,
                observations: 'Repouso recomendado.',
            },
        });
        const summary = await service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID);

        expect(summary.signers).toHaveLength(1);
        expect(summary.signers[0]).toMatchObject({
            role: 'professional',
            name: 'Ana Cardoso',
            status: 'pending',
            signatureUrl: 'https://assina.ae/abc',
        });
        expect(autentique.createDocument).toHaveBeenCalledWith(
            expect.objectContaining({ signers: [{ name: 'Ana Cardoso' }] }),
        );
        expect(enqueue).toHaveBeenCalledWith(
            expect.objectContaining({ recipientType: 'signature_professional' }),
        );
    });

    it('permite anexar arquivo já assinado para atestado médico', async () => {
        document = makeDocument({
            type: 'medical_certificate',
            payload: { purpose: 'work_leave', daysOff: 1, startDate: '2026-12-21', cidCode: null, includeCid: false, observations: null },
        });

        const summary = await service.uploadSignedForDocument(PATIENT_ID, DOCUMENT_ID, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', DOCTOR_ID);

        expect(summary).toMatchObject({ method: 'upload', status: 'signed' });
    });

    it('usa o responsável legal para menor de idade e inclui o autor da evolução quando solicitado', async () => {
        const tenYearsAgo = new Date();
        tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10);
        patient = makePatient({
            birthDate: tenYearsAgo.toISOString().slice(0, 10),
            legalGuardianName: 'Joana Silva',
            legalGuardianPhone: '11977776666',
        });
        evolution.author = { id: DOCTOR_ID, name: 'Dra. Ana Cardoso' };
        autentique.createDocument.mockResolvedValue({
            id: 'autentique-doc-1',
            signatures: [
                { publicId: 'sig-1', name: 'Joana Silva', email: null, shortLink: 'https://assina.ae/1', signedAt: null, rejectedAt: null, viewedAt: null, rejectionReason: null },
                {
                    publicId: 'sig-2',
                    name: 'Dra. Ana Cardoso',
                    email: null,
                    shortLink: 'https://assina.ae/2',
                    signedAt: null,
                    rejectedAt: null,
                    viewedAt: null,
                    rejectionReason: null,
                },
            ],
        });

        const summary = await service.createForEvolution(PATIENT_ID, EVOLUTION_ID, true, DOCTOR_ID);

        expect(summary.signers.map((signer) => [signer.role, signer.name])).toEqual([
            ['guardian', 'Joana Silva'],
            ['professional', 'Ana Cardoso'],
        ]);
        expect(autentique.createDocument).toHaveBeenCalledWith(
            expect.objectContaining({
                signers: [{ name: 'Joana Silva' }, { name: 'Ana Cardoso' }],
            }),
        );
        expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ recipientType: 'signature_guardian' }));
        expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ recipientType: 'signature_professional' }));
    });

    it('anexa documento já assinado por upload e registra auditoria/timeline', async () => {
        const summary = await service.uploadSignedForDocument(PATIENT_ID, DOCUMENT_ID, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', DOCTOR_ID);

        expect(claimUpload).toHaveBeenCalledWith(
            expect.objectContaining({
                expectedPurpose: 'document_signature_file',
                ownerEntityType: 'patient',
                ownerEntityId: PATIENT_ID,
            }),
        );
        expect(summary).toMatchObject({ method: 'upload', status: 'signed' });
        expect(summary.files.signedUrl).toContain('/api/uploads/');
        expect(auditRecord).toHaveBeenCalledWith(expect.objectContaining({ action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_UPLOADED }));
        expect(timelineRecord).toHaveBeenCalledWith(expect.objectContaining({ action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_UPLOADED }));
    });

    it('processa webhook assinado, faz download dos arquivos e ignora evento duplicado', async () => {
        const created = await service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID);
        const request = repository.requests.find((item) => item.id === created.id)!;
        const signer = repository.signers.find((item) => item.requestId === request.id)!;

        const eventPayload = {
            event: {
                id: 'evt-1',
                type: 'document.finished',
                data: {
                    id: request.autentiqueDocumentId,
                    object: 'document',
                    files: { signed: 'https://api.autentique.com.br/assinado.pdf', certified: 'https://api.autentique.com.br/certificado.pdf' },
                    signatures: [{ public_id: signer.autentiqueSignaturePublicId, action: 'Sign', signed: { created_at: '2026-12-21T12:00:00Z' } }],
                },
            },
        };
        const raw = Buffer.from(JSON.stringify(eventPayload));
        const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');

        expect(verifyAutentiqueWebhookSignature(raw, signature, WEBHOOK_SECRET)).toBe(true);
        expect(verifyAutentiqueWebhookSignature(raw, 'a'.repeat(64), WEBHOOK_SECRET)).toBe(false);

        const received = await service.receiveWebhook(raw, signature);
        expect(received.accepted).toBe(true);
        expect(received.duplicate).toBe(false);
        await service.processWebhookEvent(received.eventRecordId!, received.event!);

        const updated = await repository.findById(created.id);
        expect(updated?.request.status).toBe('signed');
        expect(updated?.request.signedAt).not.toBeNull();
        expect(updated?.request.signedFileUploadId).toBe('upload-101');
        expect(updated?.request.certificateFileUploadId).toBe('upload-102');
        expect(autentique.downloadFile).toHaveBeenCalledTimes(2);

        const duplicate = await service.receiveWebhook(raw, signature);
        expect(duplicate.duplicate).toBe(true);
    });

    it('aceita múltiplos segredos de webhook separados por vírgula', () => {
        const secondSecret = 'segundo-segredo-webhook-1234567890';
        const multiSecretService = new DocumentSignatureService({
            repository,
            documentsRepository: { findById: async () => null },
            evolutionsRepository: { findByIdAndPatientId: async () => null },
            patientsRepository: { findById: async () => null },
            usersRepository: { findById: async () => null },
            userPermissionsProvider: { getPermissions: async () => [] } as unknown as IUserPermissionsProvider,
            uploadsService: { storeGeneratedFile: vi.fn(), claimUpload: vi.fn() } as never,
            autentiqueClient: autentique as unknown as IAutentiqueClient,
            outboxRepository: { enqueue } as unknown as Pick<IWhatsappOutboxRepository, 'enqueue'>,
            sessionsRepository: { getOrCreateDefault: getSession } as never,
            webhookSecret: `${WEBHOOK_SECRET}, ${secondSecret}`,
        });
        const raw = Buffer.from('{"event":{"id":"x","type":"document.updated","data":{"object":{}}}}');
        const signature = crypto.createHmac('sha256', secondSecret).update(raw).digest('hex');
        expect(() => multiSecretService.verifyWebhook(raw, signature)).not.toThrow();
        expect(() => multiSecretService.verifyWebhook(raw, 'a'.repeat(64))).toThrow();
    });

    it('extrai payload de webhook de assinatura aceita sem dados sensíveis', () => {
        const parsed = parseAutentiqueWebhookPayload({
            event: {
                id: 'evt-sig',
                type: 'signature.accepted',
                data: {
                    object: 'signature',
                    public_id: 'sig-public-1',
                    document: 'autentique-doc-1',
                    action: 'Sign',
                    signed: '2026-12-21T12:00:00Z',
                    user: { name: 'Paciente', email: 'paciente@example.com', cpf: '12345678909' },
                },
            },
        });
        expect(parsed.documentId).toBe('autentique-doc-1');
        expect(parsed.signaturePublicId).toBe('sig-public-1');
        expect(parsed.sanitizedPayload).not.toHaveProperty('user');
        expect(JSON.stringify(parsed.sanitizedPayload)).not.toContain('paciente@example.com');
    });

    it('bloqueia exclusão quando existe assinatura registrada ou pendente', async () => {
        await service.createForDocument(PATIENT_ID, DOCUMENT_ID, DOCTOR_ID);
        await expect(service.assertCanDeleteTarget(PATIENT_ID, 'patient_document', DOCUMENT_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'DOCUMENT_SIGNATURE_LOCKED',
        });
        await expect(service.assertCanDeleteTarget(PATIENT_ID, 'patient_document', '99999999-9999-4999-8999-999999999999')).resolves.toBeUndefined();
    });

    it('cria solicitação de assinatura do contrato do orçamento com signatários configurados e vínculo budgetContractId', async () => {
        const BUDGET_ID = '66666666-6666-4666-8666-666666666666';
        const CONTRACT_ID = '77777777-7777-4777-8777-777777777777';
        const contractRow = {
            id: CONTRACT_ID,
            budgetId: BUDGET_ID,
            patientId: PATIENT_ID,
            title: 'Contrato de adesão',
            content: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paciente %paciente% — total %orcamento-total%.' }] }],
            },
            snapshot: {
                patient: { name: 'Maria Silva', cpf: '123.456.789-09', rg: '12.345.678-9', birthDate: '1990-05-15', age: 36, email: 'maria@example.com', phone: '11999999999', address: 'Rua A, 10' },
                guardian: { name: '', cpf: '', phone: '' },
                professional: { name: 'Dra. Ana Cardoso', cpf: '123.456.789-09', councilRegistration: 'CRM-SP 12345' },
                clinic: { name: 'Clínica Vértice', cnpj: '12.345.678/0001-90', phone: '1133334444', address: 'Av. B, 20' },
                budget: {
                    number: 1,
                    description: 'Tratamento',
                    issueDate: '2026-12-21',
                    dueDate: null,
                    subtotalCents: 10000,
                    discountCents: 0,
                    totalCents: 10000,
                    treatments: [{ serviceName: 'Consulta', professionalName: 'Dra. Ana Cardoso', regionsLabel: '—', totalPriceCents: 10000 }],
                    generatedAt: '2026-12-21T12:00:00.000Z',
                },
            },
            allowPatientSignature: true,
            allowProfessionalSignature: true,
            pdfUploadId: null,
            generatedById: DOCTOR_ID,
            generatedAt: new Date('2026-12-21T12:00:00.000Z'),
            createdById: DOCTOR_ID,
            updatedById: DOCTOR_ID,
            createdAt: new Date('2026-12-21T12:00:00.000Z'),
            updatedAt: new Date('2026-12-21T12:00:00.000Z'),
        };
        const accessContext = {
            contractId: CONTRACT_ID,
            budgetId: BUDGET_ID,
            patientId: PATIENT_ID,
            budget: { createdById: DOCTOR_ID, responsibleProfessionalId: DOCTOR_ID, realizanteProfessionalIds: [] },
            contract: contractRow,
        };
        autentique.createDocument.mockResolvedValue({
            id: 'autentique-contract-1',
            signatures: [
                { publicId: 'sig-patient', name: 'Maria Silva', email: null, shortLink: 'https://assina.ae/p', signedAt: null, rejectedAt: null, viewedAt: null, rejectionReason: null },
                { publicId: 'sig-prof', name: 'Ana Cardoso', email: null, shortLink: 'https://assina.ae/d', signedAt: null, rejectedAt: null, viewedAt: null, rejectionReason: null },
            ],
        });
        const budgetService = new DocumentSignatureService({
            repository,
            documentsRepository: { findById: async () => null },
            evolutionsRepository: { findByIdAndPatientId: async () => null },
            budgetContractsRepository: {
                findAccessContextById: async () => accessContext as never,
                findAccessContextByBudgetId: async () => accessContext as never,
                findById: async () => contractRow as never,
            },
            patientsRepository: { findById: async (id) => (id === PATIENT_ID ? patient : null) },
            usersRepository: {
                findById: async (id) =>
                    id === DOCTOR_ID
                        ? ({ id: DOCTOR_ID, firstName: 'Ana', lastName: 'Cardoso', phone: '11988887777' } as never)
                        : null,
            },
            userPermissionsProvider: { getPermissions: async () => ['budgets:show', 'budgets:manage'] } as unknown as IUserPermissionsProvider,
            auditLogger: { recordBestEffort: auditRecord, record: vi.fn(async () => undefined) } as IAuditLogger,
            timelineRecorder: { record: timelineRecord } as unknown as IPatientTimelineRecorder,
            uploadsService: { storeGeneratedFile, claimUpload } as never,
            autentiqueClient: autentique as unknown as IAutentiqueClient,
            outboxRepository: { enqueue } as unknown as Pick<IWhatsappOutboxRepository, 'enqueue'>,
            sessionsRepository: { getOrCreateDefault: getSession } as never,
            sandbox: true,
            webhookSecret: WEBHOOK_SECRET,
            now: () => new Date('2026-12-21T12:00:00Z'),
        });

        const summary = await budgetService.createForBudgetContract(PATIENT_ID, BUDGET_ID, DOCTOR_ID);
        expect(summary.targetType).toBe('budget_contract');
        expect(summary.signers.map((signer) => signer.role)).toEqual(['patient', 'professional']);
        expect(summary.signers[0]?.name).toBe('Maria Silva');
        expect(summary.signers[1]?.name).toBe('Dra. Ana Cardoso');
        const stored = repository.requests.find((request) => request.id === summary.id);
        expect(stored?.budgetContractId).toBe(CONTRACT_ID);
        expect(stored?.targetType).toBe('budget_contract');
        expect(storeGeneratedFile).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'document_signature_file', mimeType: 'application/pdf' }));
        expect(timelineRecord).toHaveBeenCalledWith(expect.objectContaining({ action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_REQUESTED }));

        // Operações de mutação recebem budgetId da rota e devem resolver contract.id corretamente
        const resent = await budgetService.resendForTarget('budget_contract', PATIENT_ID, BUDGET_ID, DOCTOR_ID);
        expect(resent.id).toBe(summary.id);
        expect(auditRecord).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'patient_budget_contract', entityId: CONTRACT_ID, action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_SENT }));

        const cancelled = await budgetService.cancelForTarget('budget_contract', PATIENT_ID, BUDGET_ID, DOCTOR_ID);
        expect(cancelled.status).toBe('cancelled');
        expect(autentique.deleteDocument).toHaveBeenCalledWith('autentique-contract-1');
        expect(auditRecord).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'patient_budget_contract', entityId: CONTRACT_ID, action: AUDIT_ACTIONS.DOCUMENT_SIGNATURE_CANCELLED }));
        expect(timelineRecord).toHaveBeenCalledWith(expect.objectContaining({ action: PATIENT_TIMELINE_ACTIONS.DOCUMENT_SIGNATURE_CANCELLED, metadata: { targetId: CONTRACT_ID } }));

        // Sincronização também resolve contract.id (rejeita com TERMINAL em vez de 404)
        await expect(budgetService.syncForTarget('budget_contract', PATIENT_ID, BUDGET_ID, DOCTOR_ID)).rejects.toMatchObject({ code: 'DOCUMENT_SIGNATURE_TERMINAL' });
    });

    it('sincroniza solicitação pendente de contrato de orçamento usando budgetId da rota', async () => {
        const BUDGET_ID = '66666666-6666-4666-8666-666666666667';
        const CONTRACT_ID = '77777777-7777-4777-8777-777777777778';
        const contractRow = {
            id: CONTRACT_ID,
            budgetId: BUDGET_ID,
            patientId: PATIENT_ID,
            title: 'Contrato de Tratamento',
            content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cláusula única.' }] }] },
            snapshot: {
                patient: { name: 'Maria Silva', cpf: '12345678909', rg: '', birthDate: '1990-05-15', age: 36, email: '', phone: '11999999999', address: '' },
                guardian: { name: '', cpf: '', phone: '' },
                professional: { name: 'Dra. Ana Cardoso', cpf: '', councilRegistration: 'CRO-SP 12345' },
                clinic: { name: 'Clínica Vértice', cnpj: '', phone: '', address: '' },
                budget: {
                    number: 11,
                    description: 'Implante',
                    issueDate: '2026-12-21',
                    dueDate: null,
                    subtotalCents: 150000,
                    discountCents: 0,
                    totalCents: 150000,
                    treatments: [{ serviceName: 'Implante', professionalName: 'Dra. Ana Cardoso', regionsLabel: '—', totalPriceCents: 150000 }],
                    generatedAt: '2026-12-21T12:00:00.000Z',
                },
            },
            allowPatientSignature: true,
            allowProfessionalSignature: false,
            pdfUploadId: 'existing-pdf-upload',
            generatedById: DOCTOR_ID,
            generatedAt: new Date('2026-12-21T12:00:00Z'),
            createdAt: new Date('2026-12-21T12:00:00Z'),
            updatedAt: new Date('2026-12-21T12:00:00Z'),
        };
        const accessContext = {
            contractId: CONTRACT_ID,
            budgetId: BUDGET_ID,
            patientId: PATIENT_ID,
            budget: { createdById: DOCTOR_ID, responsibleProfessionalId: DOCTOR_ID, realizanteProfessionalIds: [] },
            contract: contractRow,
        };
        autentique.createDocument.mockResolvedValue({
            id: 'autentique-contract-2',
            signatures: [
                { publicId: 'sig-patient-2', name: 'Maria Silva', email: null, shortLink: 'https://assina.ae/p2', signedAt: null, rejectedAt: null, viewedAt: null, rejectionReason: null },
            ],
        });
        const budgetService = new DocumentSignatureService({
            repository,
            documentsRepository: { findById: async () => null },
            evolutionsRepository: { findByIdAndPatientId: async () => null },
            budgetContractsRepository: {
                findAccessContextById: async () => accessContext as never,
                findAccessContextByBudgetId: async () => accessContext as never,
                findById: async () => contractRow as never,
            },
            patientsRepository: { findById: async (id) => (id === PATIENT_ID ? patient : null) },
            usersRepository: {
                findById: async (id) => (id === DOCTOR_ID ? ({ id: DOCTOR_ID, firstName: 'Ana', lastName: 'Cardoso', phone: '11988887777' } as never) : null),
            },
            userPermissionsProvider: { getPermissions: async () => ['budgets:show', 'budgets:manage'] } as unknown as IUserPermissionsProvider,
            auditLogger: { recordBestEffort: auditRecord, record: vi.fn(async () => undefined) } as IAuditLogger,
            timelineRecorder: { record: timelineRecord } as unknown as IPatientTimelineRecorder,
            uploadsService: { storeGeneratedFile, claimUpload } as never,
            autentiqueClient: autentique as unknown as IAutentiqueClient,
            outboxRepository: { enqueue } as unknown as Pick<IWhatsappOutboxRepository, 'enqueue'>,
            sessionsRepository: { getOrCreateDefault: getSession } as never,
            sandbox: true,
            webhookSecret: WEBHOOK_SECRET,
            now: () => new Date('2026-12-21T12:00:00Z'),
        });

        const summary = await budgetService.createForBudgetContract(PATIENT_ID, BUDGET_ID, DOCTOR_ID);
        const synced = await budgetService.syncForTarget('budget_contract', PATIENT_ID, BUDGET_ID, DOCTOR_ID);
        expect(synced.id).toBe(summary.id);
        expect(autentique.getDocument).toHaveBeenCalledWith('autentique-contract-2');
    });
});
