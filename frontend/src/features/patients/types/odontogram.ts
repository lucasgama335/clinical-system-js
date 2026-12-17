export type OdontogramDentitionMode = 'permanent' | 'deciduous';

export type OdontogramSurfaceCondition =
    | 'healthy'
    | 'caries'
    | 'restoration'
    | 'restoration_needed'
    | 'sealant'
    | 'fracture';

export type OdontogramToothStatus =
    | 'present'
    | 'missing'
    | 'extraction_indicated'
    | 'endodontics'
    | 'crown'
    | 'implant'
    | 'unerupted';

export type OdontogramSurfaceKey =
    | 'occlusal'
    | 'vestibular'
    | 'lingual'
    | 'mesial'
    | 'distal';

export interface OdontogramSurfaces {
    occlusal: OdontogramSurfaceCondition;
    vestibular: OdontogramSurfaceCondition;
    lingual: OdontogramSurfaceCondition;
    mesial: OdontogramSurfaceCondition;
    distal: OdontogramSurfaceCondition;
}

export interface OdontogramToothData {
    status: OdontogramToothStatus;
    surfaces: OdontogramSurfaces;
    notes: string | null;
}

export type OdontogramTeethMap = Record<string, OdontogramToothData>;

export interface ApiPatientOdontogram {
    id: string;
    patientId: string;
    title: string;
    recordedAt: string;
    dentitionMode: OdontogramDentitionMode;
    teeth: OdontogramTeethMap;
    generalNotes: string | null;
    createdBy: {
        id: string | null;
        name: string;
    } | null;
    updatedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: string;
    updatedAt: string;
}

export interface SavePatientOdontogramPayload {
    title?: string | null;
    recordedAt?: string;
    dentitionMode: OdontogramDentitionMode;
    teeth: OdontogramTeethMap;
    generalNotes: string | null;
}
