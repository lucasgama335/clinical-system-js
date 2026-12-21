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
