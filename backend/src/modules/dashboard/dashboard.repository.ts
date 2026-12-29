import { DatabaseType } from '@/database';
import { patients, users } from '@/database/schema';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { buildScopedPatientAccessCondition } from '@/modules/patients/registration/patients.repository';
import { PatientListAccessScope } from '@/modules/patients/registration/patients.types';
import { DashboardBirthdayPatientRow, DashboardBirthdayUserRow } from './dashboard.types';

export interface IDashboardRepository {
    findActiveUsersWithBirthday(monthDay: string): Promise<DashboardBirthdayUserRow[]>;
    findPatientsWithBirthday(monthDay: string, accessScope: PatientListAccessScope): Promise<DashboardBirthdayPatientRow[]>;
}

export class DrizzleDashboardRepository implements IDashboardRepository {
    constructor(private readonly db: DatabaseType) {}

    private parseMonthDay(monthDay: string): { month: number; day: number } {
        const [monthStr, dayStr] = monthDay.split('-');
        return { month: Number(monthStr), day: Number(dayStr) };
    }

    async findActiveUsersWithBirthday(monthDay: string): Promise<DashboardBirthdayUserRow[]> {
        const { month, day } = this.parseMonthDay(monthDay);
        return this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                avatarUploadId: users.avatarUploadId,
                birthDate: users.birthDate,
            })
            .from(users)
            .where(and(eq(users.isActive, true), sql`EXTRACT(MONTH FROM ${users.birthDate}) = ${month}`, sql`EXTRACT(DAY FROM ${users.birthDate}) = ${day}`))
            .orderBy(asc(users.firstName), asc(users.lastName))
            .limit(200);
    }

    async findPatientsWithBirthday(monthDay: string, accessScope: PatientListAccessScope): Promise<DashboardBirthdayPatientRow[]> {
        const { month, day } = this.parseMonthDay(monthDay);
        const conditions: SQL[] = [
            sql`EXTRACT(MONTH FROM ${patients.birthDate}) = ${month}`,
            sql`EXTRACT(DAY FROM ${patients.birthDate}) = ${day}`,
        ];
        if (accessScope.scope === 'scoped') {
            conditions.push(buildScopedPatientAccessCondition(this.db, accessScope.actorId));
        }

        return this.db
            .select({
                id: patients.id,
                fullName: patients.fullName,
                socialName: patients.socialName,
                avatarUploadId: patients.avatarUploadId,
                birthDate: patients.birthDate,
            })
            .from(patients)
            .where(and(...conditions))
            .orderBy(asc(patients.fullName))
            .limit(200);
    }
}
