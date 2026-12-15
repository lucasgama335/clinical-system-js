import {
    optionalPhoneField,
    userFirstNameField,
    userLastNameField,
} from '@/shared/validations/primitives';
import { z } from 'zod';

export const profileSchema = z.object({
    firstName: userFirstNameField('Informe seu primeiro nome (mínimo 2 caracteres).'),
    lastName: userLastNameField('Informe seu último nome (mínimo 2 caracteres).'),
    phone: optionalPhoneField,
});

export type ProfileFormValues = z.infer<typeof profileSchema>;