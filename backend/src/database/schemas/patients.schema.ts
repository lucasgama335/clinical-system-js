import { sql } from 'drizzle-orm';
import { boolean, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { departments } from './access.schema';
import { users } from './auth.schema';
import { uploads } from './uploads.schema';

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
export const patientTimelineCategory = pgEnum('patient_timeline_category', ['registration', 'appointment', 'clinical', 'document', 'financial', 'communication']);
export const patientTimelineVisibility = pgEnum('patient_timeline_visibility', ['administrative', 'clinical']);
export const patientBloodType = pgEnum('patient_blood_type', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']);
export const patientSmokingStatus = pgEnum('patient_smoking_status', ['never', 'former', 'current', 'not_informed']);
export const patientAlcoholUse = pgEnum('patient_alcohol_use', ['none', 'occasional', 'regular', 'heavy', 'not_informed']);
export const patientPhysicalActivity = pgEnum('patient_physical_activity', ['sedentary', 'light', 'moderate', 'active', 'not_informed']);
export const patientConsultationType = pgEnum('patient_consultation_type', ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up']);
export const clinicalEvolutionGrantTargetType = pgEnum('clinical_evolution_grant_target_type', ['author', 'department']);
export const patientDocumentType = pgEnum('patient_document_type', ['medical_certificate', 'prescription', 'attendance_declaration', 'companion_declaration']);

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

export interface PatientEvolutionDiagnosisJson {
    code: string;
    description: string;
    isPrimary: boolean;
}

export interface PatientVitalSignsJson {
    systolicBp: number | null;
    diastolicBp: number | null;
    heartRate: number | null;
    respiratoryRate: number | null;
    temperatureCelsius: number | null;
    oxygenSaturation: number | null;
    weightKg: number | null;
    heightCm: number | null;
    capillaryGlucoseMgDl: number | null;
}

export interface MedicalCertificatePayloadJson {
    purpose: 'work_leave' | 'school_leave' | 'physical_activity' | 'other';
    daysOff: number | null;
    startDate: string;
    cidCode: string | null;
    includeCid: boolean;
    observations: string | null;
}

export interface PrescriptionItemJson {
    medication: string;
    dosage: string;
    route: string | null;
    frequency: string;
    duration: string;
    quantity: string | null;
    instructions: string | null;
}

export interface PrescriptionPayloadJson {
    prescriptionKind: 'simple' | 'special_control';
    items: PrescriptionItemJson[];
    generalInstructions: string | null;
}

export interface AttendanceDeclarationPayloadJson {
    attendanceDate: string;
    arrivalTime: string;
    departureTime: string;
    reason: string | null;
    observations: string | null;
}

export interface CompanionDeclarationPayloadJson {
    companionName: string;
    companionCpf: string | null;
    companionRelationship: string | null;
    attendanceDate: string;
    arrivalTime: string;
    departureTime: string;
    observations: string | null;
}

export type PatientDocumentPayloadJson = MedicalCertificatePayloadJson | PrescriptionPayloadJson | AttendanceDeclarationPayloadJson | CompanionDeclarationPayloadJson;

export type OdontogramSurfaceCondition = 'healthy' | 'caries' | 'restoration' | 'restoration_needed' | 'sealant' | 'fracture';

export type OdontogramToothStatus = 'present' | 'missing' | 'extraction_indicated' | 'endodontics' | 'crown' | 'implant' | 'unerupted';

export type OdontogramDentitionMode = 'permanent' | 'deciduous';

export interface PatientOdontogramSurfacesJson {
    occlusal: OdontogramSurfaceCondition;
    vestibular: OdontogramSurfaceCondition;
    lingual: OdontogramSurfaceCondition;
    mesial: OdontogramSurfaceCondition;
    distal: OdontogramSurfaceCondition;
}

export interface PatientOdontogramToothJson {
    status: OdontogramToothStatus;
    surfaces: PatientOdontogramSurfacesJson;
    notes: string | null;
}

export type PatientOdontogramTeethMapJson = Record<string, PatientOdontogramToothJson>;

export type AnthropometrySkinfoldProtocol = 'none' | 'pollock_3' | 'pollock_7';

export interface PatientAnthropometryCircumferencesJson {
    waistCm: number | null;
    abdomenCm: number | null;
    hipCm: number | null;
    neckCm: number | null;
    chestCm: number | null;
    rightArmRelaxedCm: number | null;
    leftArmRelaxedCm: number | null;
    rightArmContractedCm: number | null;
    leftArmContractedCm: number | null;
    rightForearmCm: number | null;
    leftForearmCm: number | null;
    rightThighCm: number | null;
    leftThighCm: number | null;
    rightCalfCm: number | null;
    leftCalfCm: number | null;
}

export interface PatientAnthropometrySkinfoldsJson {
    protocol: AnthropometrySkinfoldProtocol;
    tricepsMm: number | null;
    subscapularMm: number | null;
    chestMm: number | null;
    midaxillaryMm: number | null;
    suprailiacMm: number | null;
    abdominalMm: number | null;
    thighMm: number | null;
}

export interface PatientAnthropometryBioimpedanceJson {
    bodyFatPercent: number | null;
    muscleMassKg: number | null;
    bodyWaterPercent: number | null;
    visceralFatLevel: number | null;
}

export interface PatientAnthropometryMeasurementsJson {
    weightKg: number | null;
    heightCm: number | null;
    circumferences: PatientAnthropometryCircumferencesJson;
    skinfolds: PatientAnthropometrySkinfoldsJson;
    bioimpedance: PatientAnthropometryBioimpedanceJson;
}

export const patients = pgTable(
    'patients',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        avatarUploadId: uuid('avatar_upload_id')
            .unique()
            .references(() => uploads.id, { onDelete: 'set null' }),
        fullName: varchar('full_name', { length: 180 }).notNull(),
        socialName: varchar('social_name', { length: 180 }),
        cpf: varchar('cpf', { length: 11 }).notNull(),
        rg: varchar('rg', { length: 20 }),
        birthDate: date('birth_date').notNull(),
        biologicalSex: patientBiologicalSex('biological_sex').notNull(),
        genderIdentity: patientGenderIdentity('gender_identity'),
        genderIdentityOther: varchar('gender_identity_other', { length: 100 }),
        maritalStatus: patientMaritalStatus('marital_status'),
        isIncapable: boolean('is_incapable').default(false).notNull(),
        phone: varchar('phone', { length: 30 }).notNull(),
        email: varchar('email', { length: 254 }),
        emergencyContactName: varchar('emergency_contact_name', { length: 180 }),
        emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),
        zipCode: varchar('zip_code', { length: 8 }),
        street: varchar('street', { length: 200 }),
        streetNumber: varchar('street_number', { length: 20 }),
        neighborhood: varchar('neighborhood', { length: 120 }),
        city: varchar('city', { length: 120 }),
        state: varchar('state', { length: 2 }),
        coverageType: patientCoverageType('coverage_type').default('particular').notNull(),
        insuranceName: varchar('insurance_name', { length: 150 }),
        insuranceCardNumber: varchar('insurance_card_number', { length: 80 }),
        insurancePlan: varchar('insurance_plan', { length: 100 }),
        occupation: varchar('occupation', { length: 120 }),
        workplace: varchar('workplace', { length: 180 }),
        administrativeNotes: varchar('administrative_notes', { length: 500 }),
        spouseName: varchar('spouse_name', { length: 180 }),
        spouseCpf: varchar('spouse_cpf', { length: 11 }),
        spouseBirthDate: date('spouse_birth_date'),
        spousePhone: varchar('spouse_phone', { length: 30 }),
        legalGuardianName: varchar('legal_guardian_name', { length: 180 }),
        legalGuardianRelationship: varchar('legal_guardian_relationship', { length: 80 }),
        legalGuardianCpf: varchar('legal_guardian_cpf', { length: 11 }),
        legalGuardianBirthDate: date('legal_guardian_birth_date'),
        legalGuardianPhone: varchar('legal_guardian_phone', { length: 30 }),
        // Comunicações por WhatsApp (opt-in/opt-out com registro digital de consentimento)
        whatsappOptIn: boolean('whatsapp_opt_in').default(false).notNull(),
        whatsappOptInAt: timestamp('whatsapp_opt_in_at', { withTimezone: true }),
        whatsappOptInById: uuid('whatsapp_opt_in_by_id').references(() => users.id, { onDelete: 'set null' }),
        whatsappOptInSource: varchar('whatsapp_opt_in_source', { length: 30 }),
        whatsappConsentVersion: varchar('whatsapp_consent_version', { length: 20 }),
        whatsappOptOutAt: timestamp('whatsapp_opt_out_at', { withTimezone: true }),
        // Cache da validação getNumberId do WhatsApp (invalidado quando o telefone muda)
        whatsappWid: varchar('whatsapp_wid', { length: 64 }),
        whatsappWidCheckedAt: timestamp('whatsapp_wid_checked_at', { withTimezone: true }),
        whatsappInvalidNumberAt: timestamp('whatsapp_invalid_number_at', { withTimezone: true }),
        // Controle de fadiga (recall x recommendation)
        whatsappLastRecallAt: timestamp('whatsapp_last_recall_at', { withTimezone: true }),
        whatsappLastRecommendationAt: timestamp('whatsapp_last_recommendation_at', { withTimezone: true }),
        // Controle da automação de avaliação pós-consulta: no máximo 1 pedido a cada 90 dias por paciente
        whatsappLastReviewRequestAt: timestamp('whatsapp_last_review_request_at', { withTimezone: true }),
        whatsappConsecutiveIgnoredRecalls: integer('whatsapp_consecutive_ignored_recalls').default(0).notNull(),
        lastActivityAt: timestamp('last_activity_at', { withTimezone: true }),
        lastActivityType: varchar('last_activity_type', { length: 40 }),
        lastCompletedAppointmentAt: timestamp('last_completed_appointment_at', {
            withTimezone: true,
        }),
        lastDepartmentId: uuid('last_department_id').references(() => departments.id, {
            onDelete: 'set null',
        }),
        lastProfessionalId: uuid('last_professional_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patients_cpf_idx').on(table.cpf),
        index('patients_cpf_trgm_idx').using('gin', table.cpf.op('gin_trgm_ops')),
        index('patients_phone_trgm_idx').using('gin', table.phone.op('gin_trgm_ops')),
        index('patients_full_name_trgm_idx').using('gin', table.fullName.op('gin_trgm_ops')),
        index('patients_social_name_trgm_idx').using('gin', table.socialName.op('gin_trgm_ops')),
        index('patients_email_trgm_idx').using('gin', table.email.op('gin_trgm_ops')),
        index('patients_insurance_name_trgm_idx').using('gin', table.insuranceName.op('gin_trgm_ops')),
        index('patients_created_at_id_idx').on(table.createdAt, table.id),
        index('patients_coverage_created_id_idx').on(table.coverageType, table.createdAt, table.id),
        index('patients_created_by_id_idx').on(table.createdById),
        index('patients_updated_by_id_idx').on(table.updatedById),
        index('patients_effective_activity_id_idx').on(sql`COALESCE(${table.lastActivityAt}, ${table.createdAt})`, table.id),
        index('patients_last_dept_activity_idx').on(table.lastDepartmentId, table.lastActivityAt),
        index('patients_last_prof_activity_idx').on(table.lastProfessionalId, table.lastActivityAt),
        index('patients_birth_month_day_idx').on(sql`EXTRACT(MONTH FROM ${table.birthDate})`, sql`EXTRACT(DAY FROM ${table.birthDate})`),
        index('patients_whatsapp_recall_eligible_idx')
            .on(table.lastCompletedAppointmentAt)
            .where(sql`${table.whatsappOptIn} = true AND ${table.whatsappOptOutAt} IS NULL AND ${table.whatsappInvalidNumberAt} IS NULL`),
    ],
);

export const patientTimelineEvents = pgTable(
    'patient_timeline_events',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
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

export const patientClinicalProfiles = pgTable(
    'patient_clinical_profiles',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        bloodType: patientBloodType('blood_type'),
        hasKnownAllergies: boolean('has_known_allergies'),
        allergies: jsonb('allergies').$type<PatientClinicalAllergyJson[]>().default([]).notNull(),
        clinicalAlerts: varchar('clinical_alerts', { length: 500 }),
        chronicConditions: jsonb('chronic_conditions').$type<PatientClinicalConditionJson[]>().default([]).notNull(),
        continuousMedications: jsonb('continuous_medications').$type<PatientClinicalMedicationJson[]>().default([]).notNull(),
        pastSurgeries: jsonb('past_surgeries').$type<PatientClinicalSurgeryJson[]>().default([]).notNull(),
        familyHistory: varchar('family_history', { length: 1000 }),
        smokingStatus: patientSmokingStatus('smoking_status'),
        alcoholUse: patientAlcoholUse('alcohol_use'),
        physicalActivity: patientPhysicalActivity('physical_activity'),
        generalClinicalNotes: varchar('general_clinical_notes', { length: 2000 }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [uniqueIndex('patient_clinical_profiles_patient_id_uidx').on(table.patientId)],
);

export const patientClinicalEvolutions = pgTable(
    'patient_clinical_evolutions',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
        authorName: varchar('author_name', { length: 200 }),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        consultationType: patientConsultationType('consultation_type').default('consultation').notNull(),
        occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
        chiefComplaint: varchar('chief_complaint', { length: 200 }),
        subjective: text('subjective').notNull(),
        objective: text('objective'),
        assessment: text('assessment').notNull(),
        plan: text('plan').notNull(),
        diagnoses: jsonb('diagnoses').$type<PatientEvolutionDiagnosisJson[]>().default([]).notNull(),
        vitalSigns: jsonb('vital_signs').$type<PatientVitalSignsJson | null>().default(null),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_clinical_evolutions_patient_occurred_id_idx').on(table.patientId, table.occurredAt, table.id),
        index('patient_clinical_evolutions_patient_author_occurred_id_idx').on(table.patientId, table.authorId, table.occurredAt, table.id),
        index('patient_clinical_evolutions_patient_dept_occurred_id_idx').on(table.patientId, table.departmentId, table.occurredAt, table.id),
        index('patient_clinical_evolutions_author_id_idx').on(table.authorId),
        index('patient_clinical_evolutions_department_id_idx').on(table.departmentId),
    ],
);

// Concessões de leitura delegada (somente leitura):
// - patientId === null: escopo global (todos os pacientes)
// - patientId !== null: escopo restrito ao paciente informado
export const clinicalEvolutionAccessGrants = pgTable(
    'clinical_evolution_access_grants',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        granteeUserId: uuid('grantee_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
        targetType: clinicalEvolutionGrantTargetType('target_type').notNull(),
        targetAuthorId: uuid('target_author_id').references(() => users.id, { onDelete: 'cascade' }),
        targetDepartmentId: uuid('target_department_id').references(() => departments.id, { onDelete: 'cascade' }),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        reason: varchar('reason', { length: 300 }),
        grantedById: uuid('granted_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('evolution_grants_grantee_patient_idx').on(table.granteeUserId, table.patientId, table.expiresAt),
        index('evolution_grants_grantee_target_author_idx').on(table.granteeUserId, table.targetAuthorId),
        index('evolution_grants_grantee_target_dept_idx').on(table.granteeUserId, table.targetDepartmentId),
        uniqueIndex('evolution_grants_global_author_uidx')
            .on(table.granteeUserId, table.targetAuthorId)
            .where(sql`${table.patientId} IS NULL AND ${table.targetType} = 'author'`),
        uniqueIndex('evolution_grants_global_dept_uidx')
            .on(table.granteeUserId, table.targetDepartmentId)
            .where(sql`${table.patientId} IS NULL AND ${table.targetType} = 'department'`),
        uniqueIndex('evolution_grants_patient_author_uidx')
            .on(table.granteeUserId, table.patientId, table.targetAuthorId)
            .where(sql`${table.patientId} IS NOT NULL AND ${table.targetType} = 'author'`),
        uniqueIndex('evolution_grants_patient_dept_uidx')
            .on(table.granteeUserId, table.patientId, table.targetDepartmentId)
            .where(sql`${table.patientId} IS NOT NULL AND ${table.targetType} = 'department'`),
    ],
);

export const patientAccessGrants = pgTable(
    'patient_access_grants',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        granteeUserId: uuid('grantee_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'cascade' }),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        reason: varchar('reason', { length: 300 }),
        grantedById: uuid('granted_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('patient_access_grants_grantee_patient_uidx').on(table.granteeUserId, table.patientId),
        index('patient_access_grants_grantee_expires_idx').on(table.granteeUserId, table.expiresAt),
        index('patient_access_grants_patient_idx').on(table.patientId),
    ],
);

export const patientDocuments = pgTable(
    'patient_documents',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        type: patientDocumentType('type').notNull(),
        title: varchar('title', { length: 200 }).notNull(),
        issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
        professionalId: uuid('professional_id').references(() => users.id, { onDelete: 'set null' }),
        professionalName: varchar('professional_name', { length: 200 }).notNull(),
        professionalCouncil: varchar('professional_council', { length: 80 }),
        departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
        departmentName: varchar('department_name', { length: 100 }),
        payload: jsonb('payload').$type<PatientDocumentPayloadJson>().notNull(),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_documents_patient_issued_id_idx').on(table.patientId, table.issuedAt, table.id),
        index('patient_documents_patient_type_issued_id_idx').on(table.patientId, table.type, table.issuedAt, table.id),
        index('patient_documents_professional_id_idx').on(table.professionalId),
    ],
);

export const savedPrescriptionMedications = pgTable(
    'saved_prescription_medications',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        ownerUserId: uuid('owner_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        medication: varchar('medication', { length: 200 }).notNull(),
        dosage: varchar('dosage', { length: 120 }).notNull(),
        route: varchar('route', { length: 80 }),
        frequency: varchar('frequency', { length: 160 }).notNull(),
        duration: varchar('duration', { length: 120 }).notNull(),
        quantity: varchar('quantity', { length: 80 }),
        instructions: varchar('instructions', { length: 500 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('saved_prescription_medications_owner_medication_dosage_uidx').on(
            table.ownerUserId,
            sql`lower(${table.medication})`,
            sql`lower(${table.dosage})`,
        ),
        index('saved_prescription_medications_owner_medication_idx').on(table.ownerUserId, table.medication),
    ],
);

export const patientOdontograms = pgTable(
    'patient_odontograms',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        title: varchar('title', { length: 200 }).default('Odontograma').notNull(),
        recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
        dentitionMode: varchar('dentition_mode', { length: 20 }).default('permanent').notNull(),
        teeth: jsonb('teeth').$type<PatientOdontogramTeethMapJson>().default({}).notNull(),
        generalNotes: varchar('general_notes', { length: 2000 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdByName: varchar('created_by_name', { length: 200 }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_odontograms_patient_recorded_id_idx').on(table.patientId, table.recordedAt, table.id),
        index('patient_odontograms_created_by_id_idx').on(table.createdById),
    ],
);

export const patientAnthropometricAssessments = pgTable(
    'patient_anthropometric_assessments',
    {
        id: uuid('id').defaultRandom().primaryKey(),
        patientId: uuid('patient_id')
            .notNull()
            .references(() => patients.id, { onDelete: 'restrict' }),
        title: varchar('title', { length: 200 }).default('Avaliação Antropométrica').notNull(),
        recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
        measurements: jsonb('measurements').$type<PatientAnthropometryMeasurementsJson>().notNull(),
        notes: varchar('notes', { length: 2000 }),
        createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
        createdByName: varchar('created_by_name', { length: 200 }),
        updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
        updatedByName: varchar('updated_by_name', { length: 200 }),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('patient_anthropometric_patient_recorded_id_idx').on(table.patientId, table.recordedAt, table.id),
        index('patient_anthropometric_created_by_id_idx').on(table.createdById),
    ],
);
