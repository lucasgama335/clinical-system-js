import { describe, expect, it } from 'vitest';
import type { ApiPatientDocument } from '../../types';
import {
    buildDocumentFormDefaults,
    DOCUMENT_META_BY_SLUG,
    DOCUMENT_META_BY_TYPE,
    fromLocalDateTimeInputValue,
    resolveDocumentMetaFromSlug,
    toLocalDateTimeInputValue,
    toSavePatientDocumentPayload,
} from '../patientDocuments';

describe('[UNIT TEST]: documentos do paciente', () => {
    it('resolve o metadado do documento pelo slug da rota', () => {
        expect(resolveDocumentMetaFromSlug('receitas')).toBe(DOCUMENT_META_BY_SLUG.receitas);
        expect(resolveDocumentMetaFromSlug('receitas').type).toBe('prescription');
        expect(resolveDocumentMetaFromSlug('atestados')).toBe(
            DOCUMENT_META_BY_TYPE.medical_certificate,
        );
        expect(resolveDocumentMetaFromSlug('desconhecido').type).toBe('medical_certificate');
        expect(resolveDocumentMetaFromSlug(undefined).slug).toBe('atestados');
    });

    it('converte datetime-local para ISO e de volta', () => {
        const local = '2024-03-05T09:07';
        const iso = fromLocalDateTimeInputValue(local);
        expect(iso).toBe(new Date(local).toISOString());
        expect(toLocalDateTimeInputValue(iso)).toBe(local);
        expect(toLocalDateTimeInputValue('invalida')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    });

    it('mantém data atual quando o datetime-local é inválido', () => {
        const iso = fromLocalDateTimeInputValue('invalido');
        expect(Number.isNaN(new Date(iso).getTime())).toBe(false);
    });

    it('monta padrões de formulário para novo atestado', () => {
        const defaults = buildDocumentFormDefaults('medical_certificate', null, 'd1');
        expect(defaults).toMatchObject({
            type: 'medical_certificate',
            title: '',
            departmentId: 'd1',
            purpose: 'work_leave',
            daysOff: '1',
            cidCode: '',
            includeCid: false,
            observations: '',
        });
        expect(defaults.type).toBe('medical_certificate');
        if (defaults.type === 'medical_certificate') {
            expect(defaults.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
        expect(defaults.issuedAtLocal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    });

    it('carrega dados de um atestado em edição', () => {
        const issuedAt = new Date(2024, 2, 5, 9, 7).toISOString();
        const editing = {
            type: 'medical_certificate',
            title: 'Atestado',
            issuedAt,
            department: { id: 'd2' },
            payload: {
                purpose: 'school_leave',
                daysOff: 7,
                startDate: '2024-03-05',
                cidCode: 'M54',
                includeCid: true,
                observations: 'Repouso',
            },
        } as unknown as ApiPatientDocument;

        const defaults = buildDocumentFormDefaults('medical_certificate', editing);
        expect(defaults).toMatchObject({
            type: 'medical_certificate',
            title: 'Atestado',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: 'd2',
            purpose: 'school_leave',
            daysOff: '7',
            startDate: '2024-03-05',
            cidCode: 'M54',
            includeCid: true,
            observations: 'Repouso',
        });
    });

    it('monta padrões para receita e carrega itens em edição', () => {
        const defaults = buildDocumentFormDefaults('prescription');
        expect(defaults).toMatchObject({
            type: 'prescription',
            prescriptionKind: 'simple',
            generalInstructions: '',
        });
        if (defaults.type === 'prescription') {
            expect(defaults.items).toEqual([
                {
                    medication: '',
                    dosage: '',
                    route: 'Via oral',
                    frequency: '',
                    duration: '',
                    quantity: '',
                    instructions: '',
                },
            ]);
        }

        const editing = {
            type: 'prescription',
            title: 'Receita',
            issuedAt: new Date(2024, 2, 5, 9, 7).toISOString(),
            department: null,
            payload: {
                prescriptionKind: 'special_control',
                generalInstructions: 'Uso contínuo',
                items: [
                    {
                        medication: 'Losartana',
                        dosage: '50mg',
                        route: null,
                        frequency: '12/12h',
                        duration: '30 dias',
                        quantity: null,
                        instructions: null,
                    },
                ],
            },
        } as unknown as ApiPatientDocument;

        const defaultsWithItems = buildDocumentFormDefaults('prescription', editing);
        expect(defaultsWithItems).toMatchObject({
            type: 'prescription',
            prescriptionKind: 'special_control',
            generalInstructions: 'Uso contínuo',
        });
        if (defaultsWithItems.type === 'prescription') {
            expect(defaultsWithItems.items).toEqual([
                {
                    medication: 'Losartana',
                    dosage: '50mg',
                    route: '',
                    frequency: '12/12h',
                    duration: '30 dias',
                    quantity: '',
                    instructions: '',
                },
            ]);
        }
    });

    it('monta padrões para declarações de comparecimento e acompanhamento', () => {
        const attendance = buildDocumentFormDefaults('attendance_declaration');
        expect(attendance).toMatchObject({
            type: 'attendance_declaration',
            title: '',
            reason: 'Consulta clínica',
            observations: '',
        });
        if (attendance.type === 'attendance_declaration') {
            expect(attendance.attendanceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            expect(attendance.arrivalTime).toMatch(/^\d{2}:\d{2}$/);
            expect(attendance.departureTime).toBe(attendance.arrivalTime);
        }

        const companion = buildDocumentFormDefaults('companion_declaration');
        expect(companion).toMatchObject({
            type: 'companion_declaration',
            companionName: '',
            companionCpf: '',
            companionRelationship: '',
            observations: '',
        });

        const editing = {
            type: 'companion_declaration',
            title: 'Acompanhante',
            issuedAt: new Date(2024, 2, 5, 9, 7).toISOString(),
            department: { id: 'd3' },
            payload: {
                companionName: 'Maria',
                companionCpf: '12345678901',
                companionRelationship: 'Mãe',
                attendanceDate: '2024-03-05',
                arrivalTime: '09:00',
                departureTime: '09:30',
                observations: 'Obs',
            },
        } as unknown as ApiPatientDocument;

        expect(buildDocumentFormDefaults('companion_declaration', editing)).toMatchObject({
            companionName: 'Maria',
            companionCpf: '123.456.789-01',
            companionRelationship: 'Mãe',
            attendanceDate: '2024-03-05',
            arrivalTime: '09:00',
            departureTime: '09:30',
            observations: 'Obs',
        });
    });

    it('converte o formulário de atestado em payload', () => {
        const payload = toSavePatientDocumentPayload({
            type: 'medical_certificate',
            title: '  Atestado  ',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: '  d1  ',
            purpose: 'work_leave',
            daysOff: ' 3 ',
            startDate: '2024-03-05',
            cidCode: ' m54.5 ',
            includeCid: true,
            observations: '  repouso  ',
        });

        expect(payload).toEqual({
            type: 'medical_certificate',
            title: 'Atestado',
            issuedAt: new Date('2024-03-05T09:07').toISOString(),
            departmentId: 'd1',
            purpose: 'work_leave',
            daysOff: 3,
            startDate: '2024-03-05',
            cidCode: 'M54.5',
            includeCid: true,
            observations: 'repouso',
        });

        const minimal = toSavePatientDocumentPayload({
            type: 'medical_certificate',
            title: '   ',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: '',
            purpose: 'other',
            daysOff: '',
            startDate: '2024-03-05',
            cidCode: '',
            includeCid: false,
            observations: '',
        });
        expect(minimal).toMatchObject({
            title: null,
            departmentId: null,
            daysOff: null,
            cidCode: null,
            observations: null,
        });
    });

    it('converte o formulário de receita em payload', () => {
        const payload = toSavePatientDocumentPayload({
            type: 'prescription',
            title: '',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: '',
            prescriptionKind: 'special_control',
            items: [
                {
                    medication: ' Dipirona ',
                    dosage: ' 500mg ',
                    route: ' ',
                    frequency: ' 8/8h ',
                    duration: ' 3 dias ',
                    quantity: ' ',
                    instructions: ' ',
                },
            ],
            generalInstructions: '   ',
        });

        expect(payload).toEqual({
            type: 'prescription',
            title: null,
            issuedAt: new Date('2024-03-05T09:07').toISOString(),
            departmentId: null,
            prescriptionKind: 'special_control',
            items: [
                {
                    medication: 'Dipirona',
                    dosage: '500mg',
                    route: null,
                    frequency: '8/8h',
                    duration: '3 dias',
                    quantity: null,
                    instructions: null,
                },
            ],
            generalInstructions: null,
        });
    });

    it('converte declarações de comparecimento e acompanhamento em payload', () => {
        const attendance = toSavePatientDocumentPayload({
            type: 'attendance_declaration',
            title: '   ',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: '',
            attendanceDate: '2024-03-05',
            arrivalTime: '09:00',
            departureTime: '09:30',
            reason: ' Consulta ',
            observations: '',
        });
        expect(attendance).toMatchObject({
            type: 'attendance_declaration',
            title: null,
            departmentId: null,
            reason: 'Consulta',
            observations: null,
        });

        const companion = toSavePatientDocumentPayload({
            type: 'companion_declaration',
            title: ' Acompanhante ',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: ' d1 ',
            companionName: ' Maria ',
            companionCpf: ' 123.456.789-01 ',
            companionRelationship: ' Mãe ',
            attendanceDate: '2024-03-05',
            arrivalTime: '09:00',
            departureTime: '09:30',
            observations: ' Obs ',
        });
        expect(companion).toEqual({
            type: 'companion_declaration',
            title: 'Acompanhante',
            issuedAt: new Date('2024-03-05T09:07').toISOString(),
            departmentId: 'd1',
            companionName: 'Maria',
            companionCpf: '12345678901',
            companionRelationship: 'Mãe',
            attendanceDate: '2024-03-05',
            arrivalTime: '09:00',
            departureTime: '09:30',
            observations: 'Obs',
        });

        const emptyCpf = toSavePatientDocumentPayload({
            type: 'companion_declaration',
            title: '',
            issuedAtLocal: '2024-03-05T09:07',
            departmentId: '',
            companionName: 'Maria',
            companionCpf: '   ',
            companionRelationship: '',
            attendanceDate: '2024-03-05',
            arrivalTime: '09:00',
            departureTime: '09:00',
            observations: '',
        });
        expect(emptyCpf).toMatchObject({
            companionCpf: null,
            companionRelationship: null,
            observations: null,
        });
    });
});
