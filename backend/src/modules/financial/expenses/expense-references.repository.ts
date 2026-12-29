import { DatabaseType } from '@/database';
import { departments, paymentMethods, users } from '@/database/schema';
import { asc, eq } from 'drizzle-orm';
import type { ExpenseOptions, ReferencePerson } from './expenses.types';

export interface IExpenseReferencesRepository {
    listActiveDepartments(): Promise<{ id: string; name: string }[]>;
    listActiveProfessionals(): Promise<{ id: string; name: string }[]>;
    listActivePaymentMethods(): Promise<{ id: string; name: string }[]>;
    findDepartmentById(id: string): Promise<{ id: string; name: string } | null>;
    findProfessionalById(id: string): Promise<ReferencePerson | null>;
    findPaymentMethodById(id: string): Promise<{ id: string; name: string; isActive: boolean } | null>;
    listOptions(): Promise<ExpenseOptions>;
}

export class DrizzleExpenseReferencesRepository implements IExpenseReferencesRepository {
    constructor(private readonly db: DatabaseType) {}

    async listActiveDepartments(): Promise<{ id: string; name: string }[]> {
        return this.db.select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)).limit(500);
    }

    async listActiveProfessionals(): Promise<{ id: string; name: string }[]> {
        const rows = await this.db
            .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
            .from(users)
            .where(eq(users.isActive, true))
            .orderBy(asc(users.firstName), asc(users.lastName))
            .limit(2000);
        return rows.map((row) => ({ id: row.id, name: `${row.firstName} ${row.lastName}`.trim() }));
    }

    async listActivePaymentMethods(): Promise<{ id: string; name: string }[]> {
        return this.db.select({ id: paymentMethods.id, name: paymentMethods.name }).from(paymentMethods).where(eq(paymentMethods.isActive, true)).orderBy(asc(paymentMethods.name));
    }

    async findDepartmentById(id: string): Promise<{ id: string; name: string } | null> {
        const [row] = await this.db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.id, id)).limit(1);
        return row ?? null;
    }

    async findProfessionalById(id: string): Promise<ReferencePerson | null> {
        const [row] = await this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                isActive: users.isActive,
            })
            .from(users)
            .where(eq(users.id, id))
            .limit(1);
        if (!row) return null;
        return { id: row.id, name: `${row.firstName} ${row.lastName}`.trim(), isActive: row.isActive };
    }

    async findPaymentMethodById(id: string): Promise<{ id: string; name: string; isActive: boolean } | null> {
        const [row] = await this.db
            .select({ id: paymentMethods.id, name: paymentMethods.name, isActive: paymentMethods.isActive })
            .from(paymentMethods)
            .where(eq(paymentMethods.id, id))
            .limit(1);
        return row ?? null;
    }

    async listOptions(): Promise<ExpenseOptions> {
        const [departmentList, professionalList, paymentMethodList] = await Promise.all([
            this.listActiveDepartments(),
            this.listActiveProfessionals(),
            this.listActivePaymentMethods(),
        ]);
        return {
            departments: departmentList,
            professionals: professionalList,
            paymentMethods: paymentMethodList,
        };
    }
}
