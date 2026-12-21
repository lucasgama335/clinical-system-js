import { getTodayIsoDate } from '@/shared/utils/date';
import { formatCpfMask } from '@/shared/utils/masks';
import type { PatientDocumentFormValues } from '../schemas/patientDocumentsSchemas';
import type {
    ApiPatientDocument,
    AttendanceDeclarationPayload,
    CompanionDeclarationPayload,
    MedicalCertificatePayload,
    MedicalCertificatePurpose,
    PatientDocumentRouteSlug,
    PatientDocumentType,
    PrescriptionKind,
    PrescriptionPayload,
    SavePatientDocumentPayload,
} from '../types';

export interface PatientDocumentTypeMeta {
    type: PatientDocumentType;
    slug: PatientDocumentRouteSlug;
    navLabel: string;
    singularLabel: string;
    pluralLabel: string;
    createLabel: string;
    description: string;
}

export const PATIENT_DOCUMENT_TYPE_LIST: readonly PatientDocumentTypeMeta[] = [
    {
        type: 'medical_certificate',
        slug: 'atestados',
        navLabel: 'Atestados',
        singularLabel: 'Atestado Médico',
        pluralLabel: 'Atestados Médicos',
        createLabel: 'Novo atestado',
        description:
            'Emita atestados de afastamento laboral, escolar ou aptidão com opção de inclusão de CID-10.',
    },
    {
        type: 'prescription',
        slug: 'receitas',
        navLabel: 'Receitas',
        singularLabel: 'Receituário',
        pluralLabel: 'Receitas',
        createLabel: 'Nova receita',
        description:
            'Prescrições simples ou de controle especial (em duas vias) com posologia estruturada.',
    },
    {
        type: 'attendance_declaration',
        slug: 'comparecimento',
        navLabel: 'Declaração de Comparecimento',
        singularLabel: 'Declaração de Comparecimento',
        pluralLabel: 'Declarações de Comparecimento',
        createLabel: 'Nova declaração',
        description:
            'Comprove a presença do paciente em atendimento clínico com data e horário de entrada e saída.',
    },
    {
        type: 'companion_declaration',
        slug: 'acompanhamento',
        navLabel: 'Declaração de Acompanhamento',
        singularLabel: 'Declaração de Acompanhamento',
        pluralLabel: 'Declarações de Acompanhamento',
        createLabel: 'Nova declaração',
        description:
            'Ateste a presença de acompanhante durante consulta, exame ou procedimento do paciente.',
    },
] as const;

export const DOCUMENT_META_BY_TYPE: Record<PatientDocumentType, PatientDocumentTypeMeta> = {
    medical_certificate: PATIENT_DOCUMENT_TYPE_LIST[0],
    prescription: PATIENT_DOCUMENT_TYPE_LIST[1],
    attendance_declaration: PATIENT_DOCUMENT_TYPE_LIST[2],
    companion_declaration: PATIENT_DOCUMENT_TYPE_LIST[3],
};

export const DOCUMENT_META_BY_SLUG: Record<PatientDocumentRouteSlug, PatientDocumentTypeMeta> = {
    atestados: PATIENT_DOCUMENT_TYPE_LIST[0],
    receitas: PATIENT_DOCUMENT_TYPE_LIST[1],
    comparecimento: PATIENT_DOCUMENT_TYPE_LIST[2],
    acompanhamento: PATIENT_DOCUMENT_TYPE_LIST[3],
};

export function resolveDocumentMetaFromSlug(slug?: string): PatientDocumentTypeMeta {
    if (slug && slug in DOCUMENT_META_BY_SLUG) {
        return DOCUMENT_META_BY_SLUG[slug as PatientDocumentRouteSlug];
    }
    return DOCUMENT_META_BY_TYPE.medical_certificate;
}

export const MEDICAL_CERTIFICATE_PURPOSE_LABELS: Record<MedicalCertificatePurpose, string> = {
    work_leave: 'Afastamento de atividades laborais',
    school_leave: 'Afastamento de atividades escolares',
    physical_activity: 'Dispensa de atividades físicas',
    other: 'Outros fins clínicos',
};

export const PRESCRIPTION_KIND_LABELS: Record<PrescriptionKind, string> = {
    simple: 'Receituário Simples',
    special_control: 'Controle Especial (2 vias)',
};

export function toLocalDateTimeInputValue(iso?: string): string {
    const date = iso ? new Date(iso) : new Date();
    const safe = Number.isNaN(date.getTime()) ? new Date() : date;
    const yyyy = safe.getFullYear();
    const mm = String(safe.getMonth() + 1).padStart(2, '0');
    const dd = String(safe.getDate()).padStart(2, '0');
    const hh = String(safe.getHours()).padStart(2, '0');
    const min = String(safe.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function fromLocalDateTimeInputValue(localVal: string): string {
    const parsed = new Date(localVal);
    if (Number.isNaN(parsed.getTime())) {
        return new Date().toISOString();
    }
    return parsed.toISOString();
}

export function buildDocumentFormDefaults(
    type: PatientDocumentType,
    editing?: ApiPatientDocument | null,
    defaultDepartmentId = '',
): PatientDocumentFormValues {
    const today = getTodayIsoDate();
    const nowTime = toLocalDateTimeInputValue().slice(11, 16);

    const common = {
        title: editing?.title ?? '',
        issuedAtLocal: toLocalDateTimeInputValue(editing?.issuedAt),
        departmentId: editing?.department?.id ?? defaultDepartmentId,
    };

    if (type === 'medical_certificate') {
        const p =
            editing?.type === 'medical_certificate'
                ? (editing.payload as MedicalCertificatePayload)
                : null;
        return {
            type: 'medical_certificate',
            ...common,
            purpose: p?.purpose ?? 'work_leave',
            daysOff: p?.daysOff !== null && p?.daysOff !== undefined ? String(p.daysOff) : '1',
            startDate: p?.startDate ?? today,
            cidCode: p?.cidCode ?? '',
            includeCid: p?.includeCid ?? false,
            observations: p?.observations ?? '',
        };
    }

    if (type === 'prescription') {
        const p =
            editing?.type === 'prescription' ? (editing.payload as PrescriptionPayload) : null;
        return {
            type: 'prescription',
            ...common,
            prescriptionKind: p?.prescriptionKind ?? 'simple',
            items:
                p && p.items.length > 0
                    ? p.items.map((item) => ({
                          medication: item.medication,
                          dosage: item.dosage,
                          route: item.route ?? '',
                          frequency: item.frequency,
                          duration: item.duration,
                          quantity: item.quantity ?? '',
                          instructions: item.instructions ?? '',
                      }))
                    : [
                          {
                              medication: '',
                              dosage: '',
                              route: 'Via oral',
                              frequency: '',
                              duration: '',
                              quantity: '',
                              instructions: '',
                          },
                      ],
            generalInstructions: p?.generalInstructions ?? '',
        };
    }

    if (type === 'attendance_declaration') {
        const p =
            editing?.type === 'attendance_declaration'
                ? (editing.payload as AttendanceDeclarationPayload)
                : null;
        return {
            type: 'attendance_declaration',
            ...common,
            attendanceDate: p?.attendanceDate ?? today,
            arrivalTime: p?.arrivalTime ?? nowTime,
            departureTime: p?.departureTime ?? nowTime,
            reason: p?.reason ?? 'Consulta clínica',
            observations: p?.observations ?? '',
        };
    }

    const p =
        editing?.type === 'companion_declaration'
            ? (editing.payload as CompanionDeclarationPayload)
            : null;
    return {
        type: 'companion_declaration',
        ...common,
        companionName: p?.companionName ?? '',
        companionCpf: p?.companionCpf ? formatCpfMask(p.companionCpf) : '',
        companionRelationship: p?.companionRelationship ?? '',
        attendanceDate: p?.attendanceDate ?? today,
        arrivalTime: p?.arrivalTime ?? nowTime,
        departureTime: p?.departureTime ?? nowTime,
        observations: p?.observations ?? '',
    };
}

export function toSavePatientDocumentPayload(
    values: PatientDocumentFormValues,
): SavePatientDocumentPayload {
    const common = {
        title: values.title.trim() || null,
        issuedAt: fromLocalDateTimeInputValue(values.issuedAtLocal),
        departmentId: values.departmentId.trim() || null,
    };

    switch (values.type) {
        case 'medical_certificate':
            return {
                type: 'medical_certificate',
                ...common,
                purpose: values.purpose,
                daysOff: values.daysOff.trim() === '' ? null : Number(values.daysOff.trim()),
                startDate: values.startDate,
                cidCode: values.cidCode.trim() ? values.cidCode.trim().toUpperCase() : null,
                includeCid: values.includeCid,
                observations: values.observations.trim() || null,
            };
        case 'prescription':
            return {
                type: 'prescription',
                ...common,
                prescriptionKind: values.prescriptionKind,
                items: values.items.map((item) => ({
                    medication: item.medication.trim(),
                    dosage: item.dosage.trim(),
                    route: item.route.trim() || null,
                    frequency: item.frequency.trim(),
                    duration: item.duration.trim(),
                    quantity: item.quantity.trim() || null,
                    instructions: item.instructions.trim() || null,
                })),
                generalInstructions: values.generalInstructions.trim() || null,
            };
        case 'attendance_declaration':
            return {
                type: 'attendance_declaration',
                ...common,
                attendanceDate: values.attendanceDate,
                arrivalTime: values.arrivalTime,
                departureTime: values.departureTime,
                reason: values.reason.trim() || null,
                observations: values.observations.trim() || null,
            };
        case 'companion_declaration':
            return {
                type: 'companion_declaration',
                ...common,
                companionName: values.companionName.trim(),
                companionCpf: values.companionCpf.trim()
                    ? values.companionCpf.replace(/\D/g, '')
                    : null,
                companionRelationship: values.companionRelationship.trim() || null,
                attendanceDate: values.attendanceDate,
                arrivalTime: values.arrivalTime,
                departureTime: values.departureTime,
                observations: values.observations.trim() || null,
            };
    }
}
