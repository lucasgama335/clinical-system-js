export type BiologicalSex = 'male' | 'female' | 'intersex';

export type GenderIdentity =
    | ''
    | 'cisgender_man'
    | 'cisgender_woman'
    | 'transgender_man'
    | 'transgender_woman'
    | 'non_binary'
    | 'other'
    | 'not_disclosed';

export type MaritalStatus =
    | ''
    | 'single'
    | 'married'
    | 'common_law_marriage'
    | 'divorced'
    | 'widowed'
    | 'separated'
    | 'not_informed';

export type CoverageType = 'particular' | 'convenio';
export type PatientStatus = 'active' | 'inactive';
export type BloodType = '' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface Patient {
    id: string;

    // Identificação e dados pessoais
    fullName: string;
    socialName: string;
    cpf: string;
    birthDate: string;
    biologicalSex: BiologicalSex;
    genderIdentity: GenderIdentity;
    genderIdentityOther: string;
    maritalStatus: MaritalStatus;
    isIncapable: boolean;

    // Contato e emergência
    phone: string;
    email: string;
    emergencyContactName: string;
    emergencyContactPhone: string;

    // Endereço
    zipCode: string;
    street: string;
    streetNumber: string;
    neighborhood: string;
    city: string;
    state: string;

    // Convênio / atendimento
    coverageType: CoverageType;
    insuranceName: string;
    insuranceCardNumber: string;
    insurancePlan: string;

    // Complementares e controle administrativo
    occupation: string;
    workplace: string;
    administrativeNotes: string;
    isActive: boolean;

    // Cônjuge
    spouseName: string;
    spouseCpf: string;
    spouseBirthDate: string;
    spousePhone: string;

    // Responsável legal
    legalGuardianName: string;
    legalGuardianRelationship: string;
    legalGuardianCpf: string;
    legalGuardianBirthDate: string;
    legalGuardianPhone: string;

    // Resumo clínico (usado na tela de prontuário)
    bloodType: BloodType;
    allergies: string;
    medications: string;
    medicalHistory: string;
    mainComplaint: string;
    notes: string;

    createdAt: string;
    updatedAt: string;
}

export type CreatePatientInput = Omit<Patient, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdatePatientInput = Partial<CreatePatientInput>;

export interface ClinicalRecordEntry {
    id: string;
    patientId: string;
    date: string;
    time: string;
    professionalId: string;
    professionalName: string;
    title: string;
    notes: string;
    diagnosis?: string;
    prescription?: string;
    createdAt: string;
}

export type CreateClinicalEntryInput = Omit<ClinicalRecordEntry, 'id' | 'createdAt'>;
