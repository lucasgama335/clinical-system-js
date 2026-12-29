import type { PatientClinicalEvolutionView } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.types';
import type { PatientDocumentItem } from '@/modules/patients/documents/patient-documents.types';
import type { Patient } from '@/modules/patients/registration/patients.types';
import { describe, expect, it } from 'vitest';
import { renderClinicalEvolutionPdf, renderPatientDocumentPdf } from '../pdf/document-signature-pdf';

const patient = {
    id: 'p1',
    fullName: 'Maria Silva',
    socialName: null,
    cpf: '12345678909',
    birthDate: '1990-05-15',
    phone: '11999999999',
} as Patient;

const baseDocument = {
    id: 'd1',
    patientId: 'p1',
    title: 'Declaração de Comparecimento',
    issuedAt: new Date('2026-12-21T12:00:00Z'),
    professional: { id: 'u1', name: 'Dra. Ana Cardoso', council: 'CRM-SP 12345' },
    department: null,
    updatedBy: null,
    createdAt: new Date('2026-12-21T12:00:00Z'),
    updatedAt: new Date('2026-12-21T12:00:00Z'),
};

describe('[UNIT TEST]: geração de PDF para assinatura digital', () => {
    it('gera PDF válido para receita simples e declarações', async () => {
        const prescription = {
            ...baseDocument,
            type: 'prescription',
            payload: {
                prescriptionKind: 'simple',
                items: [{ medication: 'Dipirona', dosage: '500 mg', route: 'oral', frequency: '8/8h', duration: '3 dias', quantity: '1 caixa', instructions: 'Após refeições' }],
                generalInstructions: 'Hidratação abundante.',
            },
        } as PatientDocumentItem;
        const attendance = {
            ...baseDocument,
            type: 'attendance_declaration',
            payload: { attendanceDate: '2026-12-21', arrivalTime: '08:00', departureTime: '09:30', reason: 'Consulta', observations: null },
        } as PatientDocumentItem;
        const companion = {
            ...baseDocument,
            type: 'companion_declaration',
            payload: {
                companionName: 'João Silva',
                companionCpf: '12345678909',
                companionRelationship: 'Filho',
                attendanceDate: '2026-12-21',
                arrivalTime: '08:00',
                departureTime: '09:30',
                observations: null,
            },
        } as PatientDocumentItem;
        const medicalCertificate = {
            ...baseDocument,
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
        } as PatientDocumentItem;
        const signatures = [{ name: 'Dra. Ana Cardoso', detail: 'CRM-SP 12345', caption: 'Assinatura do profissional' }];

        for (const document of [medicalCertificate, prescription, attendance, companion]) {
            const pdf = await renderPatientDocumentPdf({ patient, document, signatures });
            expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
            expect(pdf.byteLength).toBeGreaterThan(1000);
        }
    });

    it('gera PDF da evolução clínica com uma ou duas linhas de assinatura', async () => {
        const evolution = {
            id: 'e1',
            patientId: 'p1',
            consultationType: 'consultation',
            occurredAt: new Date('2026-12-21T12:00:00Z'),
            chiefComplaint: 'Cefaleia',
            subjective: 'Refere dor há 2 dias.',
            objective: 'Bom estado geral.',
            assessment: 'Cefaleia tensional.',
            plan: 'Analgésico conforme necessidade.',
            diagnoses: [{ code: 'R51', description: 'Cefaleia', isPrimary: true }],
            vitalSigns: null,
            author: { id: 'u1', name: 'Dra. Ana Cardoso' },
            department: null,
            updatedBy: null,
            createdAt: new Date('2026-12-21T12:00:00Z'),
            updatedAt: new Date('2026-12-21T12:00:00Z'),
        } as PatientClinicalEvolutionView;
        const lines = [
            { name: 'Maria Silva', detail: null, caption: 'Assinatura do paciente' },
            { name: 'Dra. Ana Cardoso', detail: null, caption: 'Assinatura do profissional' },
        ];
        const pdf = await renderClinicalEvolutionPdf({ patient, evolution, signatures: lines });
        expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
        expect(pdf.byteLength).toBeGreaterThan(1000);
    });
});
