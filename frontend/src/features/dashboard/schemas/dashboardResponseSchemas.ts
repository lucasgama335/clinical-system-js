import { z } from 'zod';

export const dashboardBirthdayPersonSchema = z.object({
    id: z.string(),
    name: z.string(),
    avatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    turnsAge: z.number(),
});

export const dashboardBirthdaysResponseSchema = z.object({
    date: z.string(),
    professionals: z.array(dashboardBirthdayPersonSchema),
    patients: z.array(dashboardBirthdayPersonSchema),
});
