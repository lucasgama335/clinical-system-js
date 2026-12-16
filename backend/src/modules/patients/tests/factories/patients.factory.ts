import { CreatePatientDTO } from '../../registration/patients.schemas';
import { CreatePatientPersistenceInput } from '../../registration/patients.types';

export const VALID_CPF_1 = '52998224725';
export const VALID_CPF_2 = '11144477735';
export const VALID_CPF_3 = '12345678909';

export function makeCreatePatientDTO(override: Partial<CreatePatientDTO> = {}): CreatePatientDTO {
    return {
        fullName: 'Maria Clara Souza',
        socialName: null,
        cpf: VALID_CPF_1,
        birthDate: '1995-05-10',
        biologicalSex: 'female',
        genderIdentity: null,
        genderIdentityOther: null,
        maritalStatus: null,
        isIncapable: false,

        phone: '79995688563',
        email: null,
        emergencyContactName: null,
        emergencyContactPhone: null,

        zipCode: null,
        street: null,
        streetNumber: null,
        neighborhood: null,
        city: null,
        state: null,

        coverageType: 'particular',
        insuranceName: null,
        insuranceCardNumber: null,
        insurancePlan: null,

        occupation: null,
        workplace: null,
        administrativeNotes: null,

        spouseName: null,
        spouseCpf: null,
        spouseBirthDate: null,
        spousePhone: null,

        legalGuardianName: null,
        legalGuardianRelationship: null,
        legalGuardianCpf: null,
        legalGuardianBirthDate: null,
        legalGuardianPhone: null,
        ...override,
    };
}

export function makeCreatePatientPersistence(override: Partial<CreatePatientPersistenceInput> = {}): CreatePatientPersistenceInput {
    return {
        ...makeCreatePatientDTO(),
        createdById: null,
        updatedById: null,
        ...override,
    };
}
