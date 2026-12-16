import {
    PatientClinicalEvolutionRecord,
    PatientClinicalEvolutionView,
    PatientConsultationType,
    PatientVitalSigns,
} from './patient-clinical-evolutions.types';

const CONSULTATION_TYPE_LABELS: Record<PatientConsultationType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno Autorizado',
};

export const EVOLUTION_COMPARABLE_FIELDS = [
    'consultationType',
    'departmentId',
    'occurredAt',
    'chiefComplaint',
    'subjective',
    'objective',
    'assessment',
    'plan',
    'diagnoses',
    'vitalSigns',
] as const;

export type EvolutionComparableField = (typeof EVOLUTION_COMPARABLE_FIELDS)[number];

const EVOLUTION_FIELD_LABELS: Record<EvolutionComparableField, string> = {
    consultationType: 'Tipo de atendimento',
    departmentId: 'Departamento/especialidade',
    occurredAt: 'Data e hora do atendimento',
    chiefComplaint: 'Queixa principal',
    subjective: 'Subjetivo (S)',
    objective: 'Objetivo (O)',
    assessment: 'Avaliação (A)',
    plan: 'Plano (P)',
    diagnoses: 'Diagnósticos (CID-10)',
    vitalSigns: 'Sinais vitais',
};

export function normalizeVitalSigns(vitalSigns: PatientVitalSigns | null | undefined): PatientVitalSigns | null {
    if (!vitalSigns) {
        return null;
    }
    const hasAnyValue = Object.values(vitalSigns).some((value) => value !== null && value !== undefined);
    return hasAnyValue ? vitalSigns : null;
}

export function mergeVitalSigns(
    existing: PatientVitalSigns | null,
    patch: Partial<PatientVitalSigns> | null | undefined,
): PatientVitalSigns | null {
    if (patch === undefined) {
        return existing;
    }
    if (patch === null) {
        return null;
    }
    const base: PatientVitalSigns = existing ?? {
        systolicBp: null,
        diastolicBp: null,
        heartRate: null,
        respiratoryRate: null,
        temperatureCelsius: null,
        oxygenSaturation: null,
        weightKg: null,
        heightCm: null,
        capillaryGlucoseMgDl: null,
    };
    const merged: PatientVitalSigns = {
        systolicBp: patch.systolicBp !== undefined ? patch.systolicBp : base.systolicBp,
        diastolicBp: patch.diastolicBp !== undefined ? patch.diastolicBp : base.diastolicBp,
        heartRate: patch.heartRate !== undefined ? patch.heartRate : base.heartRate,
        respiratoryRate: patch.respiratoryRate !== undefined ? patch.respiratoryRate : base.respiratoryRate,
        temperatureCelsius: patch.temperatureCelsius !== undefined ? patch.temperatureCelsius : base.temperatureCelsius,
        oxygenSaturation: patch.oxygenSaturation !== undefined ? patch.oxygenSaturation : base.oxygenSaturation,
        weightKg: patch.weightKg !== undefined ? patch.weightKg : base.weightKg,
        heightCm: patch.heightCm !== undefined ? patch.heightCm : base.heightCm,
        capillaryGlucoseMgDl: patch.capillaryGlucoseMgDl !== undefined ? patch.capillaryGlucoseMgDl : base.capillaryGlucoseMgDl,
    };
    return normalizeVitalSigns(merged);
}

export function toEvolutionView(
    record: PatientClinicalEvolutionRecord,
    authorName: string | null,
    departmentName: string | null,
    updatedByName: string | null,
): PatientClinicalEvolutionView {
    const resolvedAuthorName = authorName ?? record.authorName ?? null;
    const resolvedDepartmentName = departmentName ?? record.departmentName ?? null;
    const resolvedUpdatedByName = updatedByName ?? record.updatedByName ?? null;
    return {
        id: record.id,
        patientId: record.patientId,
        consultationType: record.consultationType,
        occurredAt: record.occurredAt,
        chiefComplaint: record.chiefComplaint,
        subjective: record.subjective,
        objective: record.objective,
        assessment: record.assessment,
        plan: record.plan,
        diagnoses: record.diagnoses,
        vitalSigns: record.vitalSigns,
        author: record.authorId || resolvedAuthorName ? { id: record.authorId, name: resolvedAuthorName ?? 'Profissional da equipe' } : null,
        department: record.departmentId || resolvedDepartmentName ? { id: record.departmentId, name: resolvedDepartmentName ?? 'Departamento' } : null,
        updatedBy: record.updatedById || resolvedUpdatedByName ? { id: record.updatedById, name: resolvedUpdatedByName ?? 'Profissional da equipe' } : null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

export function buildTimelineCreateSummary(consultationType: PatientConsultationType, departmentName: string | null): string {
    const typeLabel = CONSULTATION_TYPE_LABELS[consultationType];
    return departmentName ? `Atendimento: ${typeLabel} · Especialidade: ${departmentName}.` : `Atendimento: ${typeLabel}.`;
}

export function buildTimelineUpdateSummary(changedFields: readonly EvolutionComparableField[]): string {
    const labels = changedFields.map((field) => EVOLUTION_FIELD_LABELS[field]);
    if (labels.length <= 4) {
        return `Campos atualizados: ${labels.join(', ')}.`;
    }
    const remaining = labels.length - 4;
    return `Campos atualizados: ${labels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'campo' : 'campos'}.`;
}
