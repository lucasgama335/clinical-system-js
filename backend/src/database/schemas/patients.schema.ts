import { boolean, date, index, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.schema';

// Enums de Pacientes (Clínica Médica Geral)
export const patientBiologicalSex = pgEnum('patient_biological_sex', ['male', 'female', 'intersex']);
export const patientGenderIdentity = pgEnum('patient_gender_identity', [
    'cisgender_man',
    'cisgender_woman',
    'transgender_man',
    'transgender_woman',
    'non_binary',
    'other',
    'not_disclosed',
]);
export const patientMaritalStatus = pgEnum('patient_marital_status', ['single', 'married', 'common_law_marriage', 'divorced', 'widowed', 'separated', 'not_informed']);
export const patientCoverageType = pgEnum('patient_coverage_type', ['particular', 'convenio']);

// Enums da Timeline do Prontuário
export const patientTimelineCategory = pgEnum('patient_timeline_category', ['registration', 'appointment', 'clinical', 'document', 'financial']);
export const patientTimelineVisibility = pgEnum('patient_timeline_visibility', ['administrative', 'clinical']);

// Enums do Perfil Clínico Fixo (LGPD Art. 5º, II - dados sensíveis de saúde)
export const patientBloodType = pgEnum('patient_blood_type', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']);
export const patientSmokingStatus = pgEnum('patient_smoking_status', ['never', 'former', 'current', 'not_informed']);
export const patientAlcoholUse = pgEnum('patient_alcohol_use', ['none', 'occasional', 'regular', 'heavy', 'not_informed']);
export const patientPhysicalActivity = pgEnum('patient_physical_activity', ['sedentary', 'light', 'moderate', 'active', 'not_informed']);

export interface PatientClinicalAllergyJson {
    substance: string;
    category: 'medication' | 'food' | 'environmental' | 'latex' | 'contrast' | 'other';
    reaction: string | null;
    severity: 'mild' | 'moderate' | 'severe';
}

export interface PatientClinicalConditionJson {
    name: string;
    diagnosedYear: number | null;
    status: 'active' | 'controlled' | 'remission';
    notes: string | null;
}

export interface PatientClinicalMedicationJson {
    name: string;
    dosage: string | null;
    frequency: string | null;
    notes: string | null;
}

export interface PatientClinicalSurgeryJson {
    procedure: string;
    year: number | null;
    notes: string | null;
}

// Tabela de Pacientes (dados administrativos e demográficos)
export const patients = pgTable(
    'patients',
    {
        id: uuid('id').defaultRandom().primaryKey(),

        // Identificação e dados pessoais
        fullName: varchar('full_name', { length: 180 }).notNull(),
        socialName: varchar('social_name', { length: 180 }),
        // Armazenado com 11 dígitos normalizados; mantido sem UNIQUE durante a fase de testes
        cpf: varchar('cpf', { length: 11 }).notNull(),
        birthDate: date('birth_date').notNull(),
        biologicalSex: patientBiologicalSex('biological_sex').notNull(),
        genderIdentity: patientGenderIdentity('gender_identity'),
        genderIdentityOther: varchar('gender_identity_other', { length: 100 }),
        maritalStatus: patientMaritalStatus('marital_status'),
        isIncapable: boolean('is_incapable').default(false).notNull(),

        // Contato e emergência
        phone: varchar('phone', { length: 30 }).notNull(),
        email: varchar('email', { length: 254 }),
        emergencyContactName: varchar('emergency_contact_name', { length: 180 }),
        emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),

        // Endereço
        zipCode: varchar('zip_code', { length: 8 }),
        street: varchar('street', { length: 200 }),
        streetNumber: varchar('street_number', { length: 20 }),
        neighborhood: varchar('neighborhood', { length: 120 }),
        city: varchar('city', { length: 120 }),
        state: varchar('state', { length: 2 }),

        // Convênio / atendimento
        coverageType: patientCoverageType('coverage_type').default('particular').notNull(),
        insuranceName: varchar('insurance_name', { length: 150 }),
        insuranceCardNumber: varchar('insurance_card_number', { length: 80 }),
        insurancePlan: varchar('insurance_plan', { length: 100 }),

        // Complementares e controle administrativo
        occupation: varchar('occupation', { length: 120 }),
        workplace: varchar('workplace', { length: 180 }),
        administrativeNotes: varchar('administrative_notes', { length: 500 }),

        // Cônjuge (quando houver)
        spouseName: varchar('spouse_name', { length: 180 }),
        spouseCpf: varchar('spouse_cpf', { length: 11 }),
        spouseBirthDate: date('spouse_birth_date'),
        spousePhone: varchar('spouse_phone', { length: 30 }),

        // Responsável legal (obrigatório quando menor de 18 anos ou marcado como incapaz)
        legalGuardianName: varchar('legal_guardian_name', { length: 180 }),
        legalGuardianRelationship: varchar('legal_guardian_relationship', { length: 80 }),
        legalGuardianCpf: varchar('legal_guardian_cpf', { length: 11 }),
        legalGuardianBirthDate: date('legal_guardian_birth_date'),
        legalGuardianPhone: varchar('legal_guardian_phone', { length: 30 }),

        // Rastreabilidade e timestamps
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        // B-tree para lookup exato de 11 dígitos + trigramas para buscas parciais sem Full Table Scan
        index('patients_cpf_idx').on(table.cpf),
        index('patients_cpf_trgm_idx').using('gin', table.cpf.op('gin_trgm_ops')),
        index('patients_phone_trgm_idx').using('gin', table.phone.op('gin_trgm_ops')),
        index('patients_full_name_trgm_idx').using('gin', table.fullName.op('gin_trgm_ops')),
        index('patients_social_name_trgm_idx').using('gin', table.socialName.op('gin_trgm_ops')),
        index('patients_email_trgm_idx').using('gin', table.email.op('gin_trgm_ops')),
        index('patients_insurance_name_trgm_idx').using('gin', table.insuranceName.op('gin_trgm_ops')),
        index('patients_created_at_id_idx').on(table.createdAt, table.id),
    ],
);

// Tabela de Timeline do Prontuário (append-only por paciente, alimentada por todos os módulos)
export const patientTimelineEvents = pgTable(
    'patient_timeline_events',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
        // Snapshot histórico do nome do operador para preservar autoria caso a conta seja removida
        actorName: varchar('actor_name', { length: 200 }),
        category: patientTimelineCategory('category').notNull(),
        visibility: patientTimelineVisibility('visibility').default('administrative').notNull(),
        action: varchar('action', { length: 100 }).notNull(),
        title: varchar('title', { length: 180 }).notNull(),
        summary: varchar('summary', { length: 500 }),
        entityType: varchar('entity_type', { length: 60 }).notNull(),
        entityId: uuid('entity_id'),
        metadata: jsonb('metadata').$type<Record<string, unknown>>(),
        occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_timeline_events_patient_occurred_id_idx').on(table.patientId, table.occurredAt, table.id),
        index('patient_timeline_events_patient_vis_occurred_id_idx').on(table.patientId, table.visibility, table.occurredAt, table.id),
        index('patient_timeline_events_patient_cat_occurred_id_idx').on(table.patientId, table.category, table.occurredAt, table.id),
        index('patient_timeline_events_entity_idx').on(table.entityType, table.entityId),
    ],
);

// Tabela de Perfil Clínico Fixo (1:1 com paciente, desacoplada do cadastro administrativo e protegida por sigilo clínico)
export const patientClinicalProfiles = pgTable(
    'patient_clinical_profiles',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),

        // Dados clínicos críticos (exibidos também no cabeçalho do prontuário para perfis clínicos)
        bloodType: patientBloodType('blood_type'),
        // null = não avaliado | false = nega alergias conhecidas (NKDA) | true = possui alergias listadas
        hasKnownAllergies: boolean('has_known_allergies'),
        allergies: jsonb('allergies').$type<PatientClinicalAllergyJson[]>().default([]).notNull(),
        clinicalAlerts: varchar('clinical_alerts', { length: 500 }),

        // Antecedentes estruturados
        chronicConditions: jsonb('chronic_conditions').$type<PatientClinicalConditionJson[]>().default([]).notNull(),
        continuousMedications: jsonb('continuous_medications').$type<PatientClinicalMedicationJson[]>().default([]).notNull(),
        pastSurgeries: jsonb('past_surgeries').$type<PatientClinicalSurgeryJson[]>().default([]).notNull(),
        familyHistory: varchar('family_history', { length: 1000 }),

        // Hábitos de vida
        smokingStatus: patientSmokingStatus('smoking_status'),
        alcoholUse: patientAlcoholUse('alcohol_use'),
        physicalActivity: patientPhysicalActivity('physical_activity'),

        // Observações clínicas gerais fixas
        generalClinicalNotes: varchar('general_clinical_notes', { length: 2000 }),

        // Rastreabilidade e timestamps
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        // Snapshot histórico do profissional para preservar autoria caso a conta seja removida
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('patient_clinical_profiles_patient_id_uidx').on(table.patientId)],
);
