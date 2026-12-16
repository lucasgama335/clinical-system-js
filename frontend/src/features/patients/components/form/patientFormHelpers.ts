import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { isValidCpf, normalizeDigits } from '@/shared/utils/masks';
import { CreditCard, Phone, User, Users } from 'lucide-react';
import type { ChangeEvent, FocusEvent } from 'react';
import type { FieldErrors, UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import { calculateAge, isPatientMinor } from '@/features/patients/utils/clinical';

export type IntakeStep = 0 | 1 | 2 | 3;

export type CapitalizedPatientField =
    | 'fullName'
    | 'socialName'
    | 'genderIdentityOther'
    | 'emergencyContactName'
    | 'street'
    | 'neighborhood'
    | 'city'
    | 'insurancePlan'
    | 'occupation'
    | 'workplace'
    | 'spouseName'
    | 'legalGuardianName';

export type MaskedPatientField =
    | 'cpf'
    | 'phone'
    | 'emergencyContactPhone'
    | 'zipCode'
    | 'legalGuardianPhone'
    | 'legalGuardianCpf'
    | 'spouseCpf'
    | 'spousePhone';

export const PATIENT_STEPS: readonly {
    id: IntakeStep;
    title: string;
    subtitle: string;
    icon: typeof User;
}[] = [
    { id: 0, title: 'Identificação', subtitle: 'Dados pessoais', icon: User },
    { id: 1, title: 'Contato', subtitle: 'Telefone e endereço', icon: Phone },
    { id: 2, title: 'Convênio', subtitle: 'Atendimento e gestão', icon: CreditCard },
    { id: 3, title: 'Responsável', subtitle: 'Família e vínculos', icon: Users },
];

export const STEP_FIELDS: Record<IntakeStep, (keyof PatientFormValues)[]> = {
    0: [
        'fullName',
        'socialName',
        'cpf',
        'birthDate',
        'biologicalSex',
        'genderIdentity',
        'genderIdentityOther',
        'maritalStatus',
        'isIncapable',
    ],
    1: [
        'phone',
        'email',
        'emergencyContactName',
        'emergencyContactPhone',
        'zipCode',
        'street',
        'streetNumber',
        'neighborhood',
        'city',
        'state',
    ],
    2: [
        'coverageType',
        'insuranceName',
        'insuranceCardNumber',
        'insurancePlan',
        'occupation',
        'workplace',
        'administrativeNotes',
    ],
    3: [
        'spouseName',
        'spouseCpf',
        'spouseBirthDate',
        'spousePhone',
        'legalGuardianName',
        'legalGuardianRelationship',
        'legalGuardianCpf',
        'legalGuardianBirthDate',
        'legalGuardianPhone',
    ],
};

export const ALL_PATIENT_FORM_FIELDS = new Set<keyof PatientFormValues>([
    ...STEP_FIELDS[0],
    ...STEP_FIELDS[1],
    ...STEP_FIELDS[2],
    ...STEP_FIELDS[3],
]);

export const COMPLETION_WATCH_FIELDS = [
    'fullName',
    'socialName',
    'cpf',
    'birthDate',
    'biologicalSex',
    'isIncapable',
    'phone',
    'coverageType',
    'insuranceName',
    'insuranceCardNumber',
    'legalGuardianName',
    'legalGuardianRelationship',
    'legalGuardianPhone',
] as const;

export interface PatientStepsCompletion {
    requiresLegalGuardian: boolean;
    isStep0Complete: boolean;
    isStep1Complete: boolean;
    isStep2Complete: boolean;
    isStep3Complete: boolean;
    isReadyToSave: boolean;
}

export function evaluatePatientStepsCompletion(input: {
    fullName: string;
    cpf: string;
    birthDate: string;
    biologicalSex: string;
    isIncapable: boolean;
    phone: string;
    coverageType: string;
    insuranceName: string;
    insuranceCardNumber: string;
    legalGuardianName: string;
    legalGuardianRelationship: string;
    legalGuardianPhone: string;
}): PatientStepsCompletion {
    const requiresLegalGuardian = isPatientMinor(input.birthDate) || input.isIncapable;

    const phoneDigits = normalizeDigits(input.phone);
    const guardianPhoneDigits = normalizeDigits(input.legalGuardianPhone);

    const isStep0Complete =
        input.fullName.trim().length >= 3 &&
        isValidCpf(input.cpf) &&
        calculateAge(input.birthDate) !== null &&
        Boolean(input.biologicalSex);

    const isStep1Complete = phoneDigits.length >= 8 && phoneDigits.length <= 11;

    const isStep2Complete =
        input.coverageType === 'particular' ||
        (input.insuranceName.trim().length >= 2 && input.insuranceCardNumber.trim().length >= 2);

    const isStep3Complete =
        !requiresLegalGuardian ||
        (input.legalGuardianName.trim().length >= 3 &&
            input.legalGuardianRelationship.trim().length >= 2 &&
            guardianPhoneDigits.length >= 8 &&
            guardianPhoneDigits.length <= 11);

    return {
        requiresLegalGuardian,
        isStep0Complete,
        isStep1Complete,
        isStep2Complete,
        isStep3Complete,
        isReadyToSave: isStep0Complete && isStep1Complete && isStep2Complete && isStep3Complete,
    };
}

export function findFirstStepWithError(errors: FieldErrors<PatientFormValues>): IntakeStep | null {
    const errorKeys = Object.keys(errors) as (keyof PatientFormValues)[];
    for (const stepId of [0, 1, 2, 3] as IntakeStep[]) {
        if (STEP_FIELDS[stepId].some((field) => errorKeys.includes(field))) {
            return stepId;
        }
    }
    return null;
}

export function findStepForField(field: keyof PatientFormValues): IntakeStep | null {
    for (const stepId of [0, 1, 2, 3] as IntakeStep[]) {
        if (STEP_FIELDS[stepId].includes(field)) {
            return stepId;
        }
    }
    return null;
}

export function createCapitalizedFieldProps(
    form: UseFormReturn<PatientFormValues>,
    fieldName: CapitalizedPatientField,
) {
    const { onBlur, ...field } = form.register(fieldName);
    return {
        ...field,
        onBlur: (event: FocusEvent<HTMLInputElement>) => {
            const raw = event.target.value;
            const formatted = raw.trim() ? capitalizeWords(raw) : '';
            if (formatted !== raw) {
                form.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        form.formState.isSubmitted || Boolean(form.formState.errors[fieldName]),
                });
            }
            void onBlur(event);
        },
    };
}

export function createMaskedFieldProps(
    form: UseFormReturn<PatientFormValues>,
    fieldName: MaskedPatientField,
    formatter: (value: string) => string,
) {
    const { ref, name, onBlur } = form.register(fieldName);
    return {
        ref,
        name,
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
            form.setValue(fieldName, formatter(event.target.value), {
                shouldDirty: true,
                shouldTouch: true,
                shouldValidate: Boolean(
                    form.formState.touchedFields[fieldName] ||
                    form.formState.errors[fieldName] ||
                    form.formState.isSubmitted,
                ),
            });
        },
        onBlur: (event: FocusEvent<HTMLInputElement>) => {
            void onBlur(event);
            void form.trigger(fieldName);
        },
    };
}
