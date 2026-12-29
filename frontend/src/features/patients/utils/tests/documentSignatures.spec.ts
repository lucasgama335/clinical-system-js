import type { ApiPatientDocument } from '@/features/patients/types';
import { describe, expect, it } from 'vitest';
import { isDocumentEligibleForSignature } from '../documentSignatures';

function makeDocument(
    type: ApiPatientDocument['type'],
    payload: ApiPatientDocument['payload'],
): ApiPatientDocument {
    return {
        id: 'doc-1',
        patientId: 'patient-1',
        type,
        title: 'Documento',
        issuedAt: '2026-12-29T10:00:00.000Z',
        professional: { id: 'doctor-1', name: 'Dra. Ana Cardoso', council: 'CRM-SP 12345' },
        department: null,
        payload,
        updatedBy: null,
        createdAt: '2026-12-29T10:00:00.000Z',
        updatedAt: '2026-12-29T10:00:00.000Z',
        signature: null,
    };
}

const medicalCertificatePayload: ApiPatientDocument['payload'] = {
    purpose: 'work_leave',
    daysOff: 3,
    startDate: '2026-12-29',
    cidCode: null,
    includeCid: false,
    observations: null,
};

describe('[UNIT TEST]: elegibilidade de documentos para assinatura digital', () => {
    it('permite atestado médico e declarações', () => {
        expect(
            isDocumentEligibleForSignature(
                makeDocument('medical_certificate', medicalCertificatePayload),
            ),
        ).toBe(true);
        expect(
            isDocumentEligibleForSignature(
                makeDocument('attendance_declaration', {
                    attendanceDate: '2026-12-29',
                    arrivalTime: '08:00',
                    departureTime: '09:00',
                    reason: null,
                    observations: null,
                }),
            ),
        ).toBe(true);
        expect(
            isDocumentEligibleForSignature(
                makeDocument('companion_declaration', {
                    companionName: 'João Silva',
                    companionCpf: null,
                    companionRelationship: null,
                    attendanceDate: '2026-12-29',
                    arrivalTime: '08:00',
                    departureTime: '09:00',
                    observations: null,
                }),
            ),
        ).toBe(true);
    });

    it('permite apenas receituário simples e bloqueia controle especial', () => {
        const basePrescription = {
            prescriptionKind: 'simple' as const,
            items: [
                {
                    medication: 'Dipirona',
                    dosage: '500 mg',
                    route: null,
                    frequency: '8/8h',
                    duration: '3 dias',
                    quantity: null,
                    instructions: null,
                },
            ],
            generalInstructions: null,
        };
        expect(
            isDocumentEligibleForSignature(makeDocument('prescription', basePrescription)),
        ).toBe(true);
        expect(
            isDocumentEligibleForSignature(
                makeDocument('prescription', {
                    ...basePrescription,
                    prescriptionKind: 'special_control',
                }),
            ),
        ).toBe(false);
    });
});
