import { useOutletContext } from 'react-router';
import type { ApiPatient, ClinicalEvolutionVisibilityScope } from '../types';

export interface PatientRecordOutletContext {
    patient: ApiPatient;
    canUpdate: boolean;
    canViewClinical: boolean;
    canUpdateClinical: boolean;
    canViewEvolutions: boolean;
    canCreateEvolution: boolean;
    canCreateEvolutionOutsideAttendance: boolean;
    canUpdateOwnEvolution: boolean;
    canUpdateAllEvolutions: boolean;
    canDeleteOwnEvolution: boolean;
    canDeleteAllEvolutions: boolean;
    canManageEvolutionGrants: boolean;
    canReadPatientsList: boolean;
    evolutionVisibilityScope: ClinicalEvolutionVisibilityScope | null;
}

export function usePatientRecordContext(): PatientRecordOutletContext {
    return useOutletContext<PatientRecordOutletContext>();
}
