import { describe, expect, it } from 'vitest';
import { apiPatientListItemSchema, patientDetailResponseSchema } from '../patientResponseSchemas';

const patientListItem = {
    id: 'p1',
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    birthDate: '1990-05-10',
    biologicalSex: 'female',
    isIncapable: false,
    phone: '11999990000',
    email: null,
    coverageType: 'particular',
    insuranceName: null,
    insuranceCardNumber: null,
    insurancePlan: null,
    createdAt: '2025-01-01T10:00:00.000Z',
    updatedAt: '2025-01-02T10:00:00.000Z',
};

const patientDetail = {
    ...patientListItem,
    genderIdentity: null,
    genderIdentityOther: null,
    maritalStatus: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    zipCode: null,
    street: null,
    streetNumber: null,
    neighborhood: null,
    city: null,
    state: null,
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
    createdById: null,
    updatedById: null,
};

describe('[UNIT TEST]: schemas de resposta de pacientes', () => {
    it('valida avatar no item da listagem e na resposta de detalhe', () => {
        const uploadId = '123e4567-e89b-12d3-a456-426614174000';
        const avatarUrl = `/api/uploads/${uploadId}/content`;

        const listItem = apiPatientListItemSchema.parse({
            ...patientListItem,
            avatarUploadId: uploadId,
            avatarUrl,
        });
        expect(listItem.avatarUploadId).toBe(uploadId);
        expect(listItem.avatarUrl).toBe(avatarUrl);

        const detail = patientDetailResponseSchema.parse({
            patient: { ...patientDetail, avatarUploadId: uploadId, avatarUrl },
        });
        expect(detail.patient.avatarUploadId).toBe(uploadId);
        expect(detail.patient.avatarUrl).toBe(avatarUrl);
    });

    it('normaliza campos de avatar ausentes para null', () => {
        const listItem = apiPatientListItemSchema.parse(patientListItem);
        expect(listItem.avatarUploadId).toBeNull();
        expect(listItem.avatarUrl).toBeNull();

        const detail = patientDetailResponseSchema.parse({ patient: patientDetail });
        expect(detail.patient.avatarUploadId).toBeNull();
        expect(detail.patient.avatarUrl).toBeNull();
    });

    it('aceita avatar explicitamente nulo', () => {
        const detail = patientDetailResponseSchema.parse({
            patient: { ...patientDetail, avatarUploadId: null, avatarUrl: null },
        });
        expect(detail.patient.avatarUploadId).toBeNull();
        expect(detail.patient.avatarUrl).toBeNull();
    });
});
