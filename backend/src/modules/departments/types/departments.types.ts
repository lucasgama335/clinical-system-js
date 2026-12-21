import { departments } from '@/database/schema';
import { Permission } from '../../permissions/types/permissions.types';

type Prettify<T> = {
    [K in keyof T]: T[K];
} & {};
export type Department = typeof departments.$inferSelect;
export type CreateDepartmentDTO = Prettify<
    Partial<Pick<Department, 'description' | 'createdById' | 'hideInExternalMessages'>> &
        Pick<Department, 'name'> & {
            permissions?: string[];
        }
>;
export type UpdateDepartmentDTO = Prettify<
    Partial<Pick<Department, 'name' | 'description' | 'createdById' | 'updatedById' | 'hideInExternalMessages'>> & {
        permissions?: string[];
    }
>;

export type DepartmentWithPermissions = Department & {
    permissions: Permission[] | null;
};
export type DepartmentsFindManyResponse<T extends boolean> = {
    departments: T extends true ? DepartmentWithPermissions[] : Department[];
    total: number;
};

export interface DepartmentsFilters {
    name?: string;
    startDate?: Date;
    endDate?: Date;
}
