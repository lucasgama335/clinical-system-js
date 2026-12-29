import { getSystemLogoPng } from '@/common/branding/system-logo';
import { describe, expect, it } from 'vitest';
import { buildDefaultContractSignatures, renderBudgetContractPdf } from '../pdf/budget-contract-pdf';
import type { BudgetContractSnapshotJson } from '../patient-budgets.types';

const snapshot: BudgetContractSnapshotJson = {
    patient: {
        name: 'Maria Oliveira',
        cpf: '12345678901',
        rg: '12.345.678-9',
        birthDate: '1990-05-10',
        age: 36,
        email: 'maria@example.com',
        phone: '11999990000',
        address: 'Rua A, 10 - Centro - São Paulo - SP',
    },
    guardian: { name: 'José Oliveira', cpf: '10987654321', phone: '11888887777' },
    professional: { name: 'Dr. João Silva', cpf: '98765432100', councilRegistration: 'CRO-SP 12345' },
    clinic: { name: 'Clínica Vértice', cnpj: '12.345.678/0001-90', phone: '1133334444', address: 'Av. Paulista, 1000' },
    budget: {
        number: 7,
        description: 'Reabilitação oral',
        issueDate: '2026-12-28',
        dueDate: '2027-01-28',
        subtotalCents: 150000,
        discountCents: 10000,
        totalCents: 140000,
        treatments: [{ serviceName: 'Restauração', professionalName: 'Dr. João Silva', regionsLabel: '11, Face', totalPriceCents: 150000 }],
        generatedAt: '2026-12-28T12:00:00.000Z',
    },
};

describe('[UNIT TEST]: Contrato de orçamento - PDF', () => {
    it('gera PDF válido com rich text, variáveis, resumo financeiro e assinaturas', async () => {
        const buffer = await renderBudgetContractPdf({
            title: 'Contrato de adesão',
            content: {
                type: 'doc',
                content: [
                    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'CONTRATO' }] },
                    {
                        type: 'paragraph',
                        content: [
                            { type: 'text', text: 'Paciente: ', marks: [{ type: 'bold' }] },
                            { type: 'text', text: '%paciente% (CPF %paciente-cpf%)' },
                        ],
                    },
                    {
                        type: 'bulletList',
                        content: [
                            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Total: %orcamento-total%' }] }] },
                            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Pagamento conforme orçamento.' }] }] },
                        ],
                    },
                    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cláusula de dados.', marks: [{ type: 'italic' }] }] }] },
                ],
            },
            snapshot,
            signatures: buildDefaultContractSignatures(snapshot, true, true),
        });
        expect(Buffer.isBuffer(buffer)).toBe(true);
        expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
        expect(buffer.byteLength).toBeGreaterThan(1000);
        expect(buffer.toString('latin1')).toContain('/Subtype /Image');
    });

    it('carrega a logo do sistema em PNG para o cabeçalho do contrato', () => {
        const logo = getSystemLogoPng();
        expect(logo).not.toBeNull();
        expect(logo!.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    });

    it('gera contrato com várias páginas, cabeçalho de continuação e resumo incorporado ao texto', async () => {
        const buffer = await renderBudgetContractPdf({
            title: 'Contrato de Prestação de Serviços Odontológicos',
            content: {
                type: 'doc',
                content: [
                    { type: 'paragraph', content: [{ type: 'text', text: 'Tratamentos: %orcamento-tratamentos%.' }] },
                    { type: 'paragraph', content: [{ type: 'text', text: 'Valor total: %orcamento-total%.' }] },
                    ...Array.from({ length: 70 }, (_, index) => ({
                        type: 'paragraph' as const,
                        content: [{ type: 'text' as const, text: `Cláusula de teste ${index + 1} com conteúdo suficiente para preencher o contrato em várias páginas.` }],
                    })),
                ],
            },
            snapshot,
            signatures: buildDefaultContractSignatures(snapshot, true, true),
        });
        expect(Buffer.isBuffer(buffer)).toBe(true);
        expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
        expect(buffer.byteLength).toBeGreaterThan(3000);
    });

    it('inclui assinatura física de paciente e profissional quando assinatura digital está desabilitada', () => {
        const signatures = buildDefaultContractSignatures(snapshot, false, false);
        expect(signatures).toHaveLength(2);
        expect(signatures[0]?.name).toBe('Maria Oliveira');
        expect(signatures[1]?.name).toBe('Dr. João Silva');
        const onlyPatient = buildDefaultContractSignatures(snapshot, true, false);
        expect(onlyPatient).toHaveLength(1);
        expect(onlyPatient[0]?.caption).toBe('Paciente (ou responsável)');
        expect(buildDefaultContractSignatures(snapshot, false, true)[0]?.caption).toContain('profissional');
    });
});
