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

    async findActiveUsersWithBirthday(monthDay: string): Promise<DashboardBirthdayUserRow[]> {
        return this.db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                avatarUploadId: users.avatarUploadId,
                birthDate: users.birthDate,
            })
            .from(users)
            .where(
                and(
                    eq(users.isActive, true),
                    sql`TO_CHAR(${users.birthDate}, 'MM-DD') = ${monthDay}`,
                ),
            )
            .orderBy(asc(users.firstName), asc(users.lastName));
    }

    async findPatientsWithBirthday(monthDay: string, accessScope: PatientListAccessScope): Promise<DashboardBirthdayPatientRow[]> {
        const conditions: SQL[] = [
            sql`TO_CHAR(${patients.birthDate}, 'MM-DD') = ${monthDay}`,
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
            .orderBy(asc(patients.fullName));
    }
}
