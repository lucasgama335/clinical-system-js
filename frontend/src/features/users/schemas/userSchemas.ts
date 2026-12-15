import {
    normalizedUserEmailField,
    optionalPhoneField,
    strongPasswordSchema,
    userFirstNameField,
    userLastNameField,
} from '@/shared/validations/primitives';
import { z } from 'zod';

export const createUserSchema = z
    .object({
        firstName: userFirstNameField(),
        lastName: userLastNameField(),
        email: normalizedUserEmailField,
        phone: optionalPhoneField,
        password: strongPasswordSchema,
        passwordConfirmation: z.string().min(1, 'Confirme a senha.'),
        departments: z.array(z.uuid('Cada departamento deve ter um ID válido.')),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas informadas não coincidem.',
        path: ['passwordConfirmation'],
    });

export type CreateUserFormValues = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
    firstName: userFirstNameField(),
    lastName: userLastNameField(),
    email: normalizedUserEmailField,
    phone: optionalPhoneField,
});

export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;
