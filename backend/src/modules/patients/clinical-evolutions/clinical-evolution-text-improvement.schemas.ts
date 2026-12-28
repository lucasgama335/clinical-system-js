import z from 'zod';

export const CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS = [
    'chiefComplaint',
    'subjective',
    'objective',
    'assessment',
    'plan',
] as const;

export type ClinicalEvolutionImprovementField = (typeof CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS)[number];

export const CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS: Record<ClinicalEvolutionImprovementField, number> = {
    chiefComplaint: 200,
    subjective: 5000,
    objective: 5000,
    assessment: 5000,
    plan: 5000,
};

export const improveClinicalEvolutionTextSchema = z
    .object({
        field: z.enum(CLINICAL_EVOLUTION_IMPROVEMENT_FIELDS, {
            message: 'Campo inválido. Use chiefComplaint, subjective, objective, assessment ou plan.',
        }),
        text: z
            .string()
            .trim()
            .min(1, 'Informe o texto do campo para melhorar com IA.')
            .max(5000, 'O texto do campo deve ter no máximo 5000 caracteres.'),
    })
    .superRefine((data, ctx) => {
        const limit = CLINICAL_EVOLUTION_IMPROVEMENT_FIELD_LIMITS[data.field];
        if (data.text.length > limit) {
            ctx.addIssue({
                code: 'custom',
                path: ['text'],
                message:
                    data.field === 'chiefComplaint'
                        ? 'A queixa principal deve ter no máximo 200 caracteres.'
                        : 'O texto do campo deve ter no máximo 5000 caracteres.',
            });
        }
    });

export type ImproveClinicalEvolutionTextDTO = z.infer<typeof improveClinicalEvolutionTextSchema>;
