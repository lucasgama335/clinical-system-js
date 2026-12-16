import { useOutletContext } from 'react-router';
import type { ApiPatient } from '../types';

export interface PatientRecordOutletContext {
    patient: ApiPatient;
    canUpdate: boolean;
    canViewClinical: boolean;
    canUpdateClinical: boolean;
}

export function usePatientRecordContext(): PatientRecordOutletContext {
    return useOutletContext<PatientRecordOutletContext>();
}
