import z from 'zod';

export const setUserPermissionsDTOSchema = z.object({
    permissions: z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')).max(100, 'Máximo de 100 permissões permitidas.'),
});

export const setUserDeniedPermissionsDTOSchema = z.object({
    permissions: z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')).max(100, 'Máximo de 100 permissões permitidas.'),
});

export const setUserDepartmentsDTOSchema = z.object({
    departments: z.array(z.uuid('Cada ID de departamento deve ser um UUID válido.')).max(100, 'Máximo de 100 departamentos permitidos.'),
});

export const userPermissionParamsSchema = z.object({
    id: z.uuid('O ID do usuário não é um UUID válido.'),
    permissionId: z.uuid('O ID da permissão não é um UUID válido.'),
});

export const userDepartmentParamsSchema = z.object({
    id: z.uuid('O ID do usuário não é um UUID válido.'),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.'),
});
