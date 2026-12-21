import { assertActorId } from '@/common/utils/assert-actor-id';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import { calculateAgeFromIsoDate, getTodayClinicIsoDate } from '@/modules/patients/registration/patients.schemas';
import { PatientListAccessScope } from '@/modules/patients/registration/patients.types';
import { IDashboardRepository } from './dashboard.repository';
import { DashboardBirthdayPerson, DashboardBirthdaysResponse } from './dashboard.types';

function resolveAvatarUrl(avatarUploadId: string | null): string | null {
    return avatarUploadId ? buildUploadContentUrl(avatarUploadId) : null;
}

export class DashboardService {
    constructor(
        private readonly dashboardRepository: IDashboardRepository,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly nowProvider: () => Date = () => new Date(),
    ) {}

    async getBirthdaysOfDay(actorId: string): Promise<DashboardBirthdaysResponse> {
        assertActorId(actorId);
        const referenceDate = this.nowProvider();
        const todayIso = getTodayClinicIsoDate(referenceDate);
        const monthDay = todayIso.slice(5);
        const accessScope: PatientListAccessScope = this.patientAccessPolicy
            ? await this.patientAccessPolicy.resolveListScope(actorId)
            : { scope: 'all' };

        const [users, patients] = await Promise.all([
            this.dashboardRepository.findActiveUsersWithBirthday(monthDay),
            this.dashboardRepository.findPatientsWithBirthday(monthDay, accessScope),
        ]);

        const professionals: DashboardBirthdayPerson[] = users.flatMap((user) => {
            const turnsAge = user.birthDate
                ? calculateAgeFromIsoDate(user.birthDate, referenceDate)
                : null;
            if (turnsAge === null) return [];
            return [
                {
                    id: user.id,
                    name: `${user.firstName} ${user.lastName}`.trim(),
                    avatarUrl: resolveAvatarUrl(user.avatarUploadId),
                    turnsAge,
                },
            ];
        });

        const birthdayPatients: DashboardBirthdayPerson[] = patients.flatMap((patient) => {
            const turnsAge = calculateAgeFromIsoDate(patient.birthDate, referenceDate);
            if (turnsAge === null) return [];
            return [
                {
                    id: patient.id,
                    name: (patient.socialName ?? '').trim() || patient.fullName.trim(),
                    avatarUrl: resolveAvatarUrl(patient.avatarUploadId),
                    turnsAge,
                },
            ];
        });

        return {
            date: todayIso,
            professionals,
            patients: birthdayPatients,
        };
    }
}
