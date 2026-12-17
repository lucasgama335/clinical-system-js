import { z } from 'zod';

const odontogramSurfaceConditionSchema = z.enum([
    'healthy',
    'caries',
    'restoration',
    'restoration_needed',
    'sealant',
    'fracture',
]);

const odontogramToothStatusSchema = z.enum([
    'present',
    'missing',
    'extraction_indicated',
    'endodontics',
    'crown',
    'implant',
    'unerupted',
]);

const odontogramSurfacesSchema = z.object({
    occlusal: odontogramSurfaceConditionSchema,
    vestibular: odontogramSurfaceConditionSchema,
    lingual: odontogramSurfaceConditionSchema,
    mesial: odontogramSurfaceConditionSchema,
    distal: odontogramSurfaceConditionSchema,
});

const odontogramToothSchema = z.object({
    status: odontogramToothStatusSchema,
    surfaces: odontogramSurfacesSchema,
    notes: z.string().nullable(),
});

const actorSchema = z
    .object({
        id: z.string().nullable(),
        name: z.string(),
    })
    .nullable();

export const apiPatientOdontogramSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    title: z.string(),
    recordedAt: z.string(),
    dentitionMode: z.enum(['permanent', 'deciduous']),
    teeth: z.record(z.string(), odontogramToothSchema),
    generalNotes: z.string().nullable(),
    createdBy: actorSchema,
    updatedBy: actorSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const patientOdontogramsListResponseSchema = z.object({
    odontograms: z.array(apiPatientOdontogramSchema),
});

export const patientOdontogramResponseSchema = z.object({
    odontogram: apiPatientOdontogramSchema,
});
