import type { ApiPatient } from '@/features/patients/types/patient';
import type { ApiPatientDocument } from '@/features/patients/types';
import { describe, expect, it, vi } from 'vitest';
import { buildPatientDocumentPrintHtml } from '../printPatientDocument';

vi.mock('@/shared/config/branding', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/shared/config/branding')>();
    return { ...actual, getBrandPrintLogoUrl: () => null };
});

const patient = {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    birthDate: '1990-05-10',
    phone: '11988887777',
    email: 'maria@example.com',
} as ApiPatient;

const baseDocument = {
    id: 'doc-1',
    patientId: patient.id,
    title: 'Receituário Simples (1 item)',
    issuedAt: '2026-12-29T12:00:00.000Z',
    professional: { id: 'doctor-1', name: 'Dra. Ana Cardoso', council: 'CRM-SP 12345' },
    department: null,
    updatedBy: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
};

const simplePrescription = {
    ...baseDocument,
    type: 'prescription',
    payload: {
        prescriptionKind: 'simple',
        items: [
            {
                medication: 'Dipirona sódica',
                dosage: '500 mg',
                route: 'Via oral',
                frequency: '1 cp de 6/6h',
                duration: '5 dias',
                quantity: '1 caixa',
                instructions: 'Após as refeições',
            },
        ],
        generalInstructions: null,
    },
} as ApiPatientDocument;

describe('[UNIT TEST]: Impressão de documentos clínicos - formatos de papel', () => {
    it('usa A4 por padrão no receituário', () => {
        const html = buildPatientDocumentPrintHtml(patient, simplePrescription);

        expect(html).toContain('size: A4 portrait;');
        expect(html).toContain('margin: 14mm 14mm 16mm 14mm;');
        expect(html).toContain('<body class="print-format-a4">');
        expect(html).not.toContain('print-format-a5 .rx-item');
        expect(html).toContain('Dipirona sódica');
    });

    it('gera receituário em folha A5 com estilos compactos', () => {
        const html = buildPatientDocumentPrintHtml(patient, simplePrescription, {
            format: 'a5',
        });

        expect(html).toContain('size: A5 portrait;');
        expect(html).toContain('margin: 10mm 10mm 12mm 10mm;');
        expect(html).toContain('<body class="print-format-a5">');
        expect(html).toContain('.print-format-a5 .rx-item');
        expect(html).toContain('Dipirona sódica');
        expect(html).toContain('Dra. Ana Cardoso');
    });

    it('mantém as duas vias do controle especial no formato A5', () => {
        const specialPrescription = {
            ...simplePrescription,
            title: 'Receituário de Controle Especial (1 item)',
            payload: {
                ...simplePrescription.payload,
                prescriptionKind: 'special_control',
            },
        } as ApiPatientDocument;

        const html = buildPatientDocumentPrintHtml(patient, specialPrescription, {
            format: 'a5',
        });

        expect(html.match(/class="via-sheet/g)).toHaveLength(2);
        expect(html).toContain('class="via-sheet page-break"');
        expect(html).toContain('size: A5 portrait;');
        expect(html).toContain('Identificação do Comprador');
    });
});
