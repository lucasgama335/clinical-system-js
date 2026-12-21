export interface DashboardBirthdayPerson {
    id: string;
    name: string;
    avatarUrl: string | null;
    turnsAge: number;
}

export interface DashboardBirthdaysResponse {
    date: string;
    professionals: DashboardBirthdayPerson[];
    patients: DashboardBirthdayPerson[];
}

export interface DashboardBirthdayUserRow {
    id: string;
    firstName: string;
    lastName: string;
    avatarUploadId: string | null;
    birthDate: string | null;
}

export interface DashboardBirthdayPatientRow {
    id: string;
    fullName: string;
    socialName: string | null;
    avatarUploadId: string | null;
    birthDate: string;
}
