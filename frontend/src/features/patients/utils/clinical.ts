import { formatZipCodeMask } from '@/shared/utils/masks';
import type { ApiGenderIdentity, ApiMaritalStatus, ApiPatient, BiologicalSex } from '../types';

const MIN_BIRTH_YEAR = 1900;
export const CLINIC_TIMEZONE = 'America/Sao_Paulo';

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function getTodayClinicIsoDate(referenceDate: Date = new Date()): string {
    return clinicDateFormatter.format(referenceDate);
}

export function getCurrentClinicYear(referenceDate: Date = new Date()): number {
    return Number(
        new Intl.DateTimeFormat('en-CA', {
            timeZone: CLINIC_TIMEZONE,
            year: 'numeric',
        }).format(referenceDate),
    );
}

export const BIOLOGICAL_SEX_OPTIONS: readonly BiologicalSex[] = ['female', 'male', 'intersex'];

export const BIOLOGICAL_SEX_LABELS: Record<BiologicalSex, string> = {
    male: 'Masculino',
    female: 'Feminino',
    intersex: 'Intersexo',
};

export const GENDER_IDENTITY_LABELS: Record<ApiGenderIdentity, string> = {
    cisgender_man: 'Homem cisgênero',
    cisgender_woman: 'Mulher cisgênero',
    transgender_man: 'Homem transgênero',
    transgender_woman: 'Mulher transgênero',
    non_binary: 'Não binário',
    other: 'Outra',
    not_disclosed: 'Prefiro não informar',
};

export const GENDER_IDENTITY_OPTIONS = Object.entries(GENDER_IDENTITY_LABELS) as [
    ApiGenderIdentity,
    string,
][];

export const MARITAL_STATUS_LABELS: Record<ApiMaritalStatus, string> = {
    single: 'Solteiro(a)',
    married: 'Casado(a)',
    common_law_marriage: 'União estável',
    divorced: 'Divorciado(a)',
    widowed: 'Viúvo(a)',
    separated: 'Separado(a)',
    not_informed: 'Não informado',
};

export const MARITAL_STATUS_OPTIONS = Object.entries(MARITAL_STATUS_LABELS) as [
    ApiMaritalStatus,
    string,
][];

export const BRAZILIAN_STATES: readonly { uf: string; name: string }[] = [
    { uf: 'AC', name: 'Acre' },
    { uf: 'AL', name: 'Alagoas' },
    { uf: 'AP', name: 'Amapá' },
    { uf: 'AM', name: 'Amazonas' },
    { uf: 'BA', name: 'Bahia' },
    { uf: 'CE', name: 'Ceará' },
    { uf: 'DF', name: 'Distrito Federal' },
    { uf: 'ES', name: 'Espírito Santo' },
    { uf: 'GO', name: 'Goiás' },
    { uf: 'MA', name: 'Maranhão' },
    { uf: 'MT', name: 'Mato Grosso' },
    { uf: 'MS', name: 'Mato Grosso do Sul' },
    { uf: 'MG', name: 'Minas Gerais' },
    { uf: 'PA', name: 'Pará' },
    { uf: 'PB', name: 'Paraíba' },
    { uf: 'PR', name: 'Paraná' },
    { uf: 'PE', name: 'Pernambuco' },
    { uf: 'PI', name: 'Piauí' },
    { uf: 'RJ', name: 'Rio de Janeiro' },
    { uf: 'RN', name: 'Rio Grande do Norte' },
    { uf: 'RS', name: 'Rio Grande do Sul' },
    { uf: 'RO', name: 'Rondônia' },
    { uf: 'RR', name: 'Roraima' },
    { uf: 'SC', name: 'Santa Catarina' },
    { uf: 'SP', name: 'São Paulo' },
    { uf: 'SE', name: 'Sergipe' },
    { uf: 'TO', name: 'Tocantins' },
];

export const BRAZILIAN_UF_CODES = [
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'MG',
    'PA',
    'PB',
    'PR',
    'PE',
    'PI',
    'RJ',
    'RN',
    'RS',
    'RO',
    'RR',
    'SC',
    'SP',
    'SE',
    'TO',
] as const;

export const OTHER_HEALTH_PLAN_VALUE = '__outro__';

export const COMMON_HEALTH_PLANS: readonly { value: string; label: string }[] = [
    { value: 'SUS', label: 'SUS — Sistema Único de Saúde' },
    { value: 'Unimed', label: 'Unimed' },
    { value: 'Bradesco Saúde', label: 'Bradesco Saúde' },
    { value: 'Amil', label: 'Amil' },
    { value: 'SulAmérica', label: 'SulAmérica' },
    { value: 'Hapvida', label: 'Hapvida' },
    { value: 'NotreDame Intermédica', label: 'NotreDame Intermédica' },
    { value: 'Porto Seguro Saúde', label: 'Porto Seguro Saúde' },
    { value: 'Cassi', label: 'Cassi' },
    { value: 'Geap Saúde', label: 'Geap Saúde' },
    { value: 'Prevent Senior', label: 'Prevent Senior' },
    { value: 'Golden Cross', label: 'Golden Cross' },
    { value: 'Assim Saúde', label: 'Assim Saúde' },
    { value: 'São Cristóvão Saúde', label: 'São Cristóvão Saúde' },
];

export const COMMON_RELATIONSHIPS = [
    'Mãe',
    'Pai',
    'Tutor(a)',
    'Curador(a)',
    'Cônjuge',
    'Filho(a)',
    'Avô/Avó',
] as const;

export function resolveHealthPlanOption(planName: string | null | undefined): string {
    const normalized = (planName ?? '').trim();
    if (!normalized) return '';
    const match = COMMON_HEALTH_PLANS.find(
        (item) => item.value.toLowerCase() === normalized.toLowerCase(),
    );
    return match ? match.value : OTHER_HEALTH_PLAN_VALUE;
}

export function calculateAge(birthDate: string, referenceDate: Date = new Date()): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    if (year < MIN_BIRTH_YEAR) return null;

    const parsed = new Date(year, month - 1, day);
    if (
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== day
    ) {
        return null;
    }

    let age = referenceDate.getFullYear() - year;
    const monthDiff = referenceDate.getMonth() + 1 - month;
    if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < day)) {
        age -= 1;
    }

    return age >= 0 ? age : null;
}

export function isPatientMinor(birthDate: string, referenceDate: Date = new Date()): boolean {
    const age = calculateAge(birthDate, referenceDate);
    return age !== null && age < 18;
}

export function isBirthdayToday(birthDate: string, referenceDate: Date = new Date()): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
    if (!match) return false;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_BIRTH_YEAR) return false;

    const parsed = new Date(year, month - 1, day);
    if (
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== day
    ) {
        return false;
    }

    return referenceDate.getMonth() + 1 === month && referenceDate.getDate() === day;
}

export function getGuardianRequirementReason(isMinor: boolean, isIncapable: boolean): string {
    if (isMinor && isIncapable) {
        return 'paciente menor de 18 anos e com incapacidade civil/cognitiva';
    }
    if (isMinor) {
        return 'paciente menor de 18 anos';
    }
    return 'paciente com incapacidade civil/cognitiva';
}

export function getPatientDisplayName(
    patient: Pick<ApiPatient, 'fullName' | 'socialName'>,
): string {
    return (patient.socialName ?? '').trim() || patient.fullName.trim();
}

export function formatPatientAddress(
    patient: Pick<
        ApiPatient,
        'street' | 'streetNumber' | 'neighborhood' | 'city' | 'state' | 'zipCode'
    >,
): string {
    const line1 = [(patient.street ?? '').trim(), (patient.streetNumber ?? '').trim()]
        .filter(Boolean)
        .join(', ');
    const cityState = [(patient.city ?? '').trim(), (patient.state ?? '').trim().toUpperCase()]
        .filter(Boolean)
        .join(' - ');
    const zip = patient.zipCode ? `CEP ${formatZipCodeMask(patient.zipCode)}` : '';

    return [line1, (patient.neighborhood ?? '').trim(), cityState, zip].filter(Boolean).join(' · ');
}
