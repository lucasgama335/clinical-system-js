import { AppError } from '@/common/exceptions/AppError';
import { CreatePatientDTO, isMinorFromIsoDate } from './patients.schemas';
import { CreatePatientPersistenceInput, Patient, UpdatePatientPersistenceInput } from './patients.types';

const PATIENT_FIELD_LABELS: Record<string, string> = {
    fullName: 'Nome completo',
    socialName: 'Nome social',
    cpf: 'CPF',
    birthDate: 'Data de nascimento',
    biologicalSex: 'Sexo biológico',
    genderIdentity: 'Identidade de gênero',
    genderIdentityOther: 'Especificação de gênero',
    maritalStatus: 'Estado civil',
    isIncapable: 'Incapacidade civil/cognitiva',
    phone: 'Telefone principal',
    email: 'E-mail',
    emergencyContactName: 'Contato de emergência',
    emergencyContactPhone: 'Telefone de emergência',
    zipCode: 'CEP',
    street: 'Logradouro',
    streetNumber: 'Número',
    neighborhood: 'Bairro',
    city: 'Cidade',
    state: 'Estado (UF)',
    coverageType: 'Tipo de atendimento',
    insuranceName: 'Convênio',
    insuranceCardNumber: 'Carteirinha do convênio',
    insurancePlan: 'Plano do convênio',
    occupation: 'Ocupação',
    workplace: 'Local de trabalho',
    administrativeNotes: 'Observações administrativas',
    spouseName: 'Nome do cônjuge',
    spouseCpf: 'CPF do cônjuge',
    spouseBirthDate: 'Nascimento do cônjuge',
    spousePhone: 'Telefone do cônjuge',
    legalGuardianName: 'Responsável legal',
    legalGuardianRelationship: 'Vínculo do responsável',
    legalGuardianCpf: 'CPF do responsável',
    legalGuardianBirthDate: 'Nascimento do responsável',
    legalGuardianPhone: 'Telefone do responsável',
};

export interface PatientDomainInvariantState {
    birthDate: string;
    isIncapable: boolean;
    coverageType: 'particular' | 'convenio';
    insuranceName: string | null;
    insuranceCardNumber: string | null;
    legalGuardianName: string | null;
    legalGuardianRelationship: string | null;
    legalGuardianPhone: string | null;
}

export function buildUpdatedFieldsSummary(changedFields: readonly string[]): string {
    const labels = changedFields.map((field) => PATIENT_FIELD_LABELS[field] ?? field);
    if (labels.length <= 4) {
        return `Campos atualizados: ${labels.join(', ')}.`;
    }

    const remaining = labels.length - 4;
    return `Campos atualizados: ${labels.slice(0, 4).join(', ')} e mais ${remaining} ${remaining === 1 ? 'campo' : 'campos'}.`;
}

/**
 * Revalida invariantes de domínio sobre o estado efetivo sob row lock (`FOR UPDATE`),
 * impedindo que edições parciais concorrentes deixem o registro em estado inválido.
 */
export function assertPatientDomainInvariants(state: PatientDomainInvariantState): void {
    if (state.coverageType === 'convenio') {
        if (!state.insuranceName || state.insuranceName.trim().length < 2) {
            throw new AppError('O nome do convênio é obrigatório para atendimentos por convênio.', 400);
        }

        if (!state.insuranceCardNumber || state.insuranceCardNumber.trim().length < 2) {
            throw new AppError('O número da carteirinha ou do Cartão SUS é obrigatório para atendimentos por convênio.', 400);
        }
    }

    const requiresGuardian = isMinorFromIsoDate(state.birthDate) || state.isIncapable;
    if (requiresGuardian) {
        if (!state.legalGuardianName || state.legalGuardianName.trim().length < 3) {
            throw new AppError('O nome completo do responsável legal é obrigatório para menores de 18 anos ou pacientes incapazes.', 400);
        }

        if (!state.legalGuardianRelationship || state.legalGuardianRelationship.trim().length < 2) {
            throw new AppError('O vínculo/parentesco do responsável legal é obrigatório.', 400);
        }

        if (!state.legalGuardianPhone || state.legalGuardianPhone.length < 8) {
            throw new AppError('O telefone do responsável legal é obrigatório.', 400);
        }
    }
}

export function buildPatientCreatePersistenceInput(data: CreatePatientDTO, actorId: string): CreatePatientPersistenceInput {
    const isParticular = data.coverageType === 'particular';
    const genderIdentity = data.genderIdentity ?? null;

    return {
        fullName: data.fullName,
        socialName: data.socialName ?? null,
        cpf: data.cpf,
        birthDate: data.birthDate,
        biologicalSex: data.biologicalSex,
        genderIdentity,
        genderIdentityOther: genderIdentity === 'other' ? (data.genderIdentityOther ?? null) : null,
        maritalStatus: data.maritalStatus ?? null,
        isIncapable: data.isIncapable,
        phone: data.phone,
        email: data.email ?? null,
        emergencyContactName: data.emergencyContactName ?? null,
        emergencyContactPhone: data.emergencyContactPhone ?? null,
        zipCode: data.zipCode ?? null,
        street: data.street ?? null,
        streetNumber: data.streetNumber ?? null,
        neighborhood: data.neighborhood ?? null,
        city: data.city ?? null,
        state: data.state ?? null,
        coverageType: data.coverageType,
        insuranceName: isParticular ? null : (data.insuranceName ?? null),
        insuranceCardNumber: isParticular ? null : (data.insuranceCardNumber ?? null),
        insurancePlan: isParticular ? null : (data.insurancePlan ?? null),
        occupation: data.occupation ?? null,
        workplace: data.workplace ?? null,
        administrativeNotes: data.administrativeNotes ?? null,
        spouseName: data.spouseName ?? null,
        spouseCpf: data.spouseCpf ?? null,
        spouseBirthDate: data.spouseBirthDate ?? null,
        spousePhone: data.spousePhone ?? null,
        legalGuardianName: data.legalGuardianName ?? null,
        legalGuardianRelationship: data.legalGuardianRelationship ?? null,
        legalGuardianCpf: data.legalGuardianCpf ?? null,
        legalGuardianBirthDate: data.legalGuardianBirthDate ?? null,
        legalGuardianPhone: data.legalGuardianPhone ?? null,
        createdById: actorId,
        updatedById: null,
    };
}

export function normalizePatientUpdatePayload(
    definedEntries: Array<[string, unknown]>,
    existing: Patient,
): UpdatePatientPersistenceInput {
    const updatePayload: UpdatePatientPersistenceInput = Object.fromEntries(definedEntries);

    const effectiveCoverageType = updatePayload.coverageType ?? existing.coverageType;
    if (effectiveCoverageType === 'particular') {
        if (existing.insuranceName !== null || updatePayload.insuranceName !== undefined) {
            updatePayload.insuranceName = null;
        }
        if (existing.insuranceCardNumber !== null || updatePayload.insuranceCardNumber !== undefined) {
            updatePayload.insuranceCardNumber = null;
        }
        if (existing.insurancePlan !== null || updatePayload.insurancePlan !== undefined) {
            updatePayload.insurancePlan = null;
        }
    }

    const effectiveGenderIdentity = updatePayload.genderIdentity !== undefined ? updatePayload.genderIdentity : existing.genderIdentity;
    if (effectiveGenderIdentity !== 'other' && (existing.genderIdentityOther !== null || updatePayload.genderIdentityOther !== undefined)) {
        updatePayload.genderIdentityOther = null;
    }

    return updatePayload;
}
