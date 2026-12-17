import { DatabaseType, TransactionClient } from '@/database';
import {
    departments,
    paymentMethodDepartments,
    paymentMethodFees,
    paymentMethodProfessionals,
    paymentMethods,
    userDepartments,
    users,
} from '@/database/schema';
import { and, asc, eq, exists, inArray, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import type {
    FinancialPricingMode,
    PaymentMethodFeeItem,
    PaymentMethodView,
    PaymentMethodsListFilters,
    ScopedLinkItem,
} from '../types/financial-settings.types';

export interface PersistPaymentMethodData {
    name: string;
    pricingMode: FinancialPricingMode;
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
    isActive: boolean;
    fees: PaymentMethodFeeItem[];
    departmentIds: string[];
    professionalIds: string[];
}

export interface IPaymentMethodsRepository {
    findMany(filters?: PaymentMethodsListFilters): Promise<PaymentMethodView[]>;
    findById(id: string): Promise<PaymentMethodView | null>;
    findByName(name: string, excludeId?: string): Promise<{ id: string; name: string } | null>;
    departmentsExist(departmentIds: string[]): Promise<boolean>;
    professionalsExist(professionalIds: string[]): Promise<boolean>;
    create(data: PersistPaymentMethodData & { createdById: string }, db?: TransactionClient): Promise<PaymentMethodView>;
    update(id: string, data: PersistPaymentMethodData & { updatedById: string }, db?: TransactionClient): Promise<PaymentMethodView | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzlePaymentMethodsRepository implements IPaymentMethodsRepository {
    constructor(private readonly db: DatabaseType) {}

    private async attachRelations(
        methods: (typeof paymentMethods.$inferSelect)[],
        db: DatabaseType | TransactionClient = this.db,
    ): Promise<PaymentMethodView[]> {
        if (methods.length === 0) return [];

        const methodIds = methods.map((m) => m.id);
        const [feeRows, deptLinks, profLinks] = await Promise.all([
            db
                .select({
                    paymentMethodId: paymentMethodFees.paymentMethodId,
                    installments: paymentMethodFees.installments,
                    feeBps: paymentMethodFees.feeBps,
                })
                .from(paymentMethodFees)
                .where(inArray(paymentMethodFees.paymentMethodId, methodIds))
                .orderBy(asc(paymentMethodFees.installments)),
            db
                .select({
                    paymentMethodId: paymentMethodDepartments.paymentMethodId,
                    id: departments.id,
                    name: departments.name,
                })
                .from(paymentMethodDepartments)
                .innerJoin(departments, eq(paymentMethodDepartments.departmentId, departments.id))
                .where(inArray(paymentMethodDepartments.paymentMethodId, methodIds))
                .orderBy(asc(departments.name)),
            db
                .select({
                    paymentMethodId: paymentMethodProfessionals.paymentMethodId,
                    id: users.id,
                    firstName: users.firstName,
                    lastName: users.lastName,
                })
                .from(paymentMethodProfessionals)
                .innerJoin(users, eq(paymentMethodProfessionals.professionalId, users.id))
                .where(inArray(paymentMethodProfessionals.paymentMethodId, methodIds))
                .orderBy(asc(users.firstName), asc(users.lastName)),
        ]);

        const feesByMethod = new Map<string, PaymentMethodFeeItem[]>();
        for (const fee of feeRows) {
            const list = feesByMethod.get(fee.paymentMethodId) ?? [];
            list.push({ installments: fee.installments, feeBps: fee.feeBps });
            feesByMethod.set(fee.paymentMethodId, list);
        }

        const deptsByMethod = new Map<string, ScopedLinkItem[]>();
        for (const link of deptLinks) {
            const list = deptsByMethod.get(link.paymentMethodId) ?? [];
            list.push({ id: link.id, name: link.name });
            deptsByMethod.set(link.paymentMethodId, list);
        }

        const profsByMethod = new Map<string, ScopedLinkItem[]>();
        for (const link of profLinks) {
            const list = profsByMethod.get(link.paymentMethodId) ?? [];
            list.push({ id: link.id, name: `${link.firstName} ${link.lastName}`.trim() });
            profsByMethod.set(link.paymentMethodId, list);
        }

        return methods.map((method) => ({
            id: method.id,
            name: method.name,
            pricingMode: method.pricingMode,
            supportsInstallments: method.supportsInstallments,
            maxInstallments: method.maxInstallments,
            defaultFeeBps: method.defaultFeeBps,
            isActive: method.isActive,
            fees: feesByMethod.get(method.id) ?? [],
            departments: deptsByMethod.get(method.id) ?? [],
            professionals: profsByMethod.get(method.id) ?? [],
            createdAt: method.createdAt,
            updatedAt: method.updatedAt,
        }));
    }

    async findMany(filters: PaymentMethodsListFilters = {}): Promise<PaymentMethodView[]> {
        const conditions: SQL[] = [];

        if (filters.isActive !== undefined) {
            conditions.push(eq(paymentMethods.isActive, filters.isActive));
        }

        if (filters.forProfessionalId || filters.forDepartmentId) {
            const unlinkedClause = and(
                notExists(
                    this.db
                        .select({ id: paymentMethodDepartments.id })
                        .from(paymentMethodDepartments)
                        .where(eq(paymentMethodDepartments.paymentMethodId, paymentMethods.id)),
                ),
                notExists(
                    this.db
                        .select({ id: paymentMethodProfessionals.id })
                        .from(paymentMethodProfessionals)
                        .where(eq(paymentMethodProfessionals.paymentMethodId, paymentMethods.id)),
                ),
            );

            const scopeBranches: SQL[] = [];
            if (unlinkedClause) {
                scopeBranches.push(unlinkedClause);
            }
            if (filters.forProfessionalId) {
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: paymentMethodProfessionals.id })
                            .from(paymentMethodProfessionals)
                            .where(
                                and(
                                    eq(paymentMethodProfessionals.paymentMethodId, paymentMethods.id),
                                    eq(paymentMethodProfessionals.professionalId, filters.forProfessionalId),
                                ),
                            ),
                    ),
                );
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: paymentMethodDepartments.id })
                            .from(paymentMethodDepartments)
                            .innerJoin(
                                userDepartments,
                                eq(paymentMethodDepartments.departmentId, userDepartments.departmentId),
                            )
                            .where(
                                and(
                                    eq(paymentMethodDepartments.paymentMethodId, paymentMethods.id),
                                    eq(userDepartments.userId, filters.forProfessionalId),
                                ),
                            ),
                    ),
                );
            }
            if (filters.forDepartmentId) {
                scopeBranches.push(
                    exists(
                        this.db
                            .select({ id: paymentMethodDepartments.id })
                            .from(paymentMethodDepartments)
                            .where(
                                and(
                                    eq(paymentMethodDepartments.paymentMethodId, paymentMethods.id),
                                    eq(paymentMethodDepartments.departmentId, filters.forDepartmentId),
                                ),
                            ),
                    ),
                );
            }

            const scopeCondition = or(...scopeBranches);
            if (scopeCondition) {
                conditions.push(scopeCondition);
            }
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const rows = await this.db
            .select()
            .from(paymentMethods)
            .where(whereClause)
            .orderBy(asc(paymentMethods.name), asc(paymentMethods.id));

        return this.attachRelations(rows);
    }

    async findById(id: string, db: DatabaseType | TransactionClient = this.db): Promise<PaymentMethodView | null> {
        const [row] = await db.select().from(paymentMethods).where(eq(paymentMethods.id, id)).limit(1);
        if (!row) return null;
        const [attached] = await this.attachRelations([row], db);
        return attached ?? null;
    }

    async findByName(name: string, excludeId?: string): Promise<{ id: string; name: string } | null> {
        const nameMatch = sql`lower(${paymentMethods.name}) = lower(${name})`;
        const whereClause = excludeId ? and(nameMatch, ne(paymentMethods.id, excludeId)) : nameMatch;
        const [row] = await this.db
            .select({ id: paymentMethods.id, name: paymentMethods.name })
            .from(paymentMethods)
            .where(whereClause)
            .limit(1);
        return row ?? null;
    }

    async departmentsExist(departmentIds: string[]): Promise<boolean> {
        if (departmentIds.length === 0) return true;
        const uniqueIds = [...new Set(departmentIds)];
        const found = await this.db
            .select({ id: departments.id })
            .from(departments)
            .where(inArray(departments.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async professionalsExist(professionalIds: string[]): Promise<boolean> {
        if (professionalIds.length === 0) return true;
        const uniqueIds = [...new Set(professionalIds)];
        const found = await this.db
            .select({ id: users.id })
            .from(users)
            .where(inArray(users.id, uniqueIds));
        return found.length === uniqueIds.length;
    }

    async create(data: PersistPaymentMethodData & { createdById: string }, db: TransactionClient = this.db as unknown as TransactionClient): Promise<PaymentMethodView> {
        const [inserted] = await db
            .insert(paymentMethods)
            .values({
                name: data.name,
                pricingMode: data.pricingMode,
                supportsInstallments: data.supportsInstallments,
                maxInstallments: data.maxInstallments,
                defaultFeeBps: data.defaultFeeBps,
                isActive: data.isActive,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning({ id: paymentMethods.id });

        if (data.fees.length > 0) {
            await db.insert(paymentMethodFees).values(
                data.fees.map((item) => ({
                    paymentMethodId: inserted.id,
                    installments: item.installments,
                    feeBps: item.feeBps,
                })),
            );
        }

        if (data.departmentIds.length > 0) {
            await db.insert(paymentMethodDepartments).values(
                data.departmentIds.map((departmentId) => ({
                    paymentMethodId: inserted.id,
                    departmentId,
                })),
            );
        }

        if (data.professionalIds.length > 0) {
            await db.insert(paymentMethodProfessionals).values(
                data.professionalIds.map((professionalId) => ({
                    paymentMethodId: inserted.id,
                    professionalId,
                })),
            );
        }

        const created = await this.findById(inserted.id, db);
        if (!created) {
            throw new Error('Falha ao recarregar meio de pagamento recém-criado.');
        }
        return created;
    }

    async update(
        id: string,
        data: PersistPaymentMethodData & { updatedById: string },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<PaymentMethodView | null> {
        const [updated] = await db
            .update(paymentMethods)
            .set({
                name: data.name,
                pricingMode: data.pricingMode,
                supportsInstallments: data.supportsInstallments,
                maxInstallments: data.maxInstallments,
                defaultFeeBps: data.defaultFeeBps,
                isActive: data.isActive,
                updatedById: data.updatedById,
                updatedAt: new Date(),
            })
            .where(eq(paymentMethods.id, id))
            .returning({ id: paymentMethods.id });

        if (!updated) {
            return null;
        }

        await db.delete(paymentMethodFees).where(eq(paymentMethodFees.paymentMethodId, id));
        if (data.fees.length > 0) {
            await db.insert(paymentMethodFees).values(
                data.fees.map((item) => ({
                    paymentMethodId: id,
                    installments: item.installments,
                    feeBps: item.feeBps,
                })),
            );
        }

        await db.delete(paymentMethodDepartments).where(eq(paymentMethodDepartments.paymentMethodId, id));
        if (data.departmentIds.length > 0) {
            await db.insert(paymentMethodDepartments).values(
                data.departmentIds.map((departmentId) => ({
                    paymentMethodId: id,
                    departmentId,
                })),
            );
        }

        await db.delete(paymentMethodProfessionals).where(eq(paymentMethodProfessionals.paymentMethodId, id));
        if (data.professionalIds.length > 0) {
            await db.insert(paymentMethodProfessionals).values(
                data.professionalIds.map((professionalId) => ({
                    paymentMethodId: id,
                    professionalId,
                })),
            );
        }

        return this.findById(id, db);
    }

    async delete(id: string, db: TransactionClient = this.db as unknown as TransactionClient): Promise<void> {
        await db.delete(paymentMethods).where(eq(paymentMethods.id, id));
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
