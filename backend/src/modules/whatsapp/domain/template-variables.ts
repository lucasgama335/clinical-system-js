import type { WhatsappTemplateVariables } from './template-renderer';

export interface AppointmentTemplateContext {
    startsAt: Date;
    professionalName: string;
    departmentName: string | null;
    departmentHidden: boolean;
}

export interface TemplateVariablesInput {
    patient: {
        fullName: string;
        socialName?: string | null;
    };
    appointment?: AppointmentTemplateContext | null;
    clinicDisplayName?: string | null;
    clinicContactPhone?: string | null;
    googleReviewUrl?: string | null;
    timezone?: string;
}

const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

export function getFirstPatientName(patient: { fullName: string; socialName?: string | null }): string {
    const source = (patient.socialName?.trim() || patient.fullName).trim();
    return source.split(/\s+/)[0] ?? '';
}

export function formatAppointmentDateParts(startsAt: Date, timezone: string = DEFAULT_TIMEZONE): { data: string; hora: string; diaSemana: string } {
    const parts = new Intl.DateTimeFormat('pt-BR', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(startsAt);
    const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: timezone, weekday: 'long' }).format(startsAt);
    return {
        data: `${get('day')}/${get('month')}`,
        hora: `${get('hour')}:${get('minute')}`,
        diaSemana: weekday,
    };
}

export function buildTemplateVariables(input: TemplateVariablesInput): WhatsappTemplateVariables {
    const timezone = input.timezone ?? DEFAULT_TIMEZONE;
    const clinicDisplayName = input.clinicDisplayName?.trim() || '';
    const variables: WhatsappTemplateVariables = {
        primeiro_nome: getFirstPatientName(input.patient),
        clinica_nome: clinicDisplayName,
        clinica_telefone: input.clinicContactPhone?.trim() || '',
        link_avaliacao: input.googleReviewUrl?.trim() || '',
    };

    if (input.appointment) {
        const { data, hora, diaSemana } = formatAppointmentDateParts(input.appointment.startsAt, timezone);
        variables.data = data;
        variables.hora = hora;
        variables.dia_semana = diaSemana;
        variables.profissional = input.appointment.professionalName;
        variables.departamento = input.appointment.departmentHidden ? clinicDisplayName : (input.appointment.departmentName ?? '');
    }

    return variables;
}
