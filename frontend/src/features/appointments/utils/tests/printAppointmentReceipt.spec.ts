import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAppointment } from '../../types';
import { buildAppointmentReceiptPrintHtml } from '../printAppointmentReceipt';

const brandPrintMock = vi.hoisted(() => ({
    getBrandPrintLogoUrl: vi.fn(() => null as string | null),
}));

vi.mock('@/shared/config/branding', () => ({
    getBrandPrintLogoUrl: brandPrintMock.getBrandPrintLogoUrl,
}));

const BASE_APPOINTMENT: ApiAppointment = {
    id: '11111111-1111-4111-8111-111111111111',
    patientId: 'p1',
    patientName: 'Maria Oliveira',
    patientAvatarUrl: null,
    professionalId: 'u1',
    professionalName: 'Dra. Ana Cardoso',
    professionalAvatarUrl: null,
    departmentId: 'd1',
    departmentName: 'Laboratório',
    date: '2026-12-29',
    startTime: '09:00',
    endTime: '09:30',
    startsAt: '2026-12-29T12:00:00.000Z',
    endsAt: '2026-12-29T12:30:00.000Z',
    type: 'consultation',
    status: 'scheduled',
    waitingRoomAt: null,
    inProgressAt: null,
    completedAt: null,
    attendanceDurationSeconds: null,
    examDeliveryForecastDate: null,
    notes: null,
    createdById: 'u1',
    updatedById: null,
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
};

const PATIENT_SUMMARY = {
    cpf: '12345678901',
    phone: '11999990000',
    coverageType: 'particular' as const,
    insuranceName: null,
    insurancePlan: null,
};

describe('[UNIT TEST]: impressão de comprovante e guias de agendamento', () => {
    beforeEach(() => {
        brandPrintMock.getBrandPrintLogoUrl.mockReturnValue(null);
    });

    it('gera comprovante comum com os dados do agendamento e sem bloco de exame', () => {
        const html = buildAppointmentReceiptPrintHtml({
            appointment: BASE_APPOINTMENT,
            patient: PATIENT_SUMMARY,
            emittedAt: new Date('2026-12-28T12:00:00.000Z'),
        });

        expect(html).toContain('Comprovante de Agendamento');
        expect(html).toContain('AG-20261229-11111111');
        expect(html).toContain('Maria Oliveira');
        expect(html).toContain('Dra. Ana Cardoso');
        expect(html).toContain('29/12/2026');
        expect(html).toContain('09:00 às 09:30');
        expect(html).toContain('Agendado');
        expect(html).not.toContain('Guia da Clínica');
        expect(html).not.toContain('Guia do Paciente');
        expect(html).not.toContain('Informações importantes na ordem de serviço');
    });

    it('gera duas guias na mesma página para exame com as informações da imagem', () => {
        const html = buildAppointmentReceiptPrintHtml({
            appointment: {
                ...BASE_APPOINTMENT,
                type: 'exam',
                examDeliveryForecastDate: '2026-12-30',
            },
            patient: PATIENT_SUMMARY,
        });

        expect(html).toContain('Guia da Clínica');
        expect(html).toContain('Guia do Paciente');
        expect(html.match(/class="guide /g)).toHaveLength(2);
        expect(html).toContain('Corte aqui');
        expect(html).toContain('Previsão de entrega do exame');
        expect(html).toContain('30/12/2026');
        expect(html).toContain('Avale-nos');
        expect(html).toContain('avale-nos-qr.png');
        expect(html).toContain('Informações importantes na ordem de serviço');
        expect(html).toContain(
            'O exame será entregue mediante a apresentação deste protocolo, ou apresentação de documento de identidade do responsável pelas informações, de seg. à quin. das 08h às 17h e sex. das 08h às 15h.',
        );
        expect(html).toContain(
            'A data de entrega dos resultados poderá ser alterada, devido a necessidades técnicas, sem aviso prévio.',
        );
        expect(html).toContain(
            'Caso seja necessário, autorizo o envio de minhas amostras para análise em outras instituições de referência.',
        );
        expect(html).toContain(
            'IPG - Instituto Paulo Gomes, Praça Humberto Ferreira, nº 200, Centro, Estância/SE.',
        );
        expect(html).toContain(
            'Fones: (79) 3522-2143 / (79) 3522-5760 / (79) 99807-3037',
        );
        expect(html).toContain('@page { size: A4 portrait; margin: 8mm; }');
    });

    it('inclui a logo quando disponível e escapa conteúdo dinâmico', () => {
        brandPrintMock.getBrandPrintLogoUrl.mockReturnValue(
            'https://app.clinica.test/assets/brand/logo.png',
        );
        const html = buildAppointmentReceiptPrintHtml({
            appointment: {
                ...BASE_APPOINTMENT,
                patientName: '<script>alert(1)</script>',
                notes: 'Linha 1 & <b>Linha 2</b>',
            },
            patient: PATIENT_SUMMARY,
        });

        expect(html).toContain(
            '<img class="brand-logo" src="https://app.clinica.test/assets/brand/logo.png"',
        );
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).toContain('Linha 1 &amp; &lt;b&gt;Linha 2&lt;/b&gt;');
    });
});
