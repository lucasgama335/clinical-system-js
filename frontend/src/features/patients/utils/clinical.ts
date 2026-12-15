import { formatZipCodeMask, normalizeDigits } from '@/shared/utils/masks';
import type {
    BiologicalSex,
    GenderIdentity,
    MaritalStatus,
    Patient,
    PatientStatus,
} from '../types';

export const BIOLOGICAL_SEX_OPTIONS: readonly BiologicalSex[] = ['female', 'male', 'intersex'];

export const BIOLOGICAL_SEX_LABELS: Record<BiologicalSex, string> = {
    male: 'Masculino',
    female: 'Feminino',
    intersex: 'Intersexo',
};

export const GENDER_IDENTITY_LABELS: Record<Exclude<GenderIdentity, ''>, string> = {
    cisgender_man: 'Homem cisgênero',
    cisgender_woman: 'Mulher cisgênero',
    transgender_man: 'Homem transgênero',
    transgender_woman: 'Mulher transgênero',
    non_binary: 'Não binário',
    other: 'Outra',
    not_disclosed: 'Prefiro não informar',
};

export const GENDER_IDENTITY_OPTIONS = Object.entries(GENDER_IDENTITY_LABELS) as [
    Exclude<GenderIdentity, ''>,
    string,
][];

export const MARITAL_STATUS_LABELS: Record<Exclude<MaritalStatus, ''>, string> = {
    single: 'Solteiro(a)',
    married: 'Casado(a)',
    common_law_marriage: 'União estável',
    divorced: 'Divorciado(a)',
    widowed: 'Viúvo(a)',
    separated: 'Separado(a)',
    not_informed: 'Não informado',
};

export const MARITAL_STATUS_OPTIONS = Object.entries(MARITAL_STATUS_LABELS) as [
    Exclude<MaritalStatus, ''>,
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

export function resolveHealthPlanOption(planName: string | undefined): string {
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

export function getGuardianRequirementReason(isMinor: boolean, isIncapable: boolean): string {
    if (isMinor && isIncapable) {
        return 'paciente menor de 18 anos e com incapacidade civil/cognitiva';
    }
    if (isMinor) {
        return 'paciente menor de 18 anos';
    }
    return 'paciente com incapacidade civil/cognitiva';
}

export function getPatientDisplayName(patient: Pick<Patient, 'fullName' | 'socialName'>): string {
    return patient.socialName.trim() || patient.fullName.trim();
}

export function formatPatientAddress(
    patient: Pick<
        Patient,
        'street' | 'streetNumber' | 'neighborhood' | 'city' | 'state' | 'zipCode'
    >,
): string {
    const line1 = [patient.street.trim(), patient.streetNumber.trim()].filter(Boolean).join(', ');
    const cityState = [patient.city.trim(), patient.state.trim().toUpperCase()]
        .filter(Boolean)
        .join(' - ');
    const zip = patient.zipCode ? `CEP ${formatZipCodeMask(patient.zipCode)}` : '';

    return [line1, patient.neighborhood.trim(), cityState, zip].filter(Boolean).join(' · ');
}

export function filterPatients(
    patients: readonly Patient[],
    filters: { search: string; status: PatientStatus | 'all' },
): Patient[] {
    const normalizedSearch = filters.search.trim().toLowerCase();
    const searchDigits = normalizeDigits(filters.search);

    return patients.filter((patient) => {
        if (filters.status === 'active' && !patient.isActive) return false;
        if (filters.status === 'inactive' && patient.isActive) return false;

        if (!normalizedSearch) return true;

        const textMatch =
            patient.fullName.toLowerCase().includes(normalizedSearch) ||
            patient.socialName.toLowerCase().includes(normalizedSearch) ||
            patient.email.toLowerCase().includes(normalizedSearch) ||
            patient.insuranceName.toLowerCase().includes(normalizedSearch);

        if (textMatch) return true;

        if (searchDigits.length > 0) {
            return (
                normalizeDigits(patient.cpf).includes(searchDigits) ||
                normalizeDigits(patient.phone).includes(searchDigits)
            );
        }

        return false;
    });
}
