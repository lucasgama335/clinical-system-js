import * as dicomParser from 'dicom-parser';

export interface ParsedDicomInstanceMetadata {
    studyInstanceUid: string;
    seriesInstanceUid: string;
    sopInstanceUid: string;
    studyDescription: string | null;
    seriesDescription: string | null;
    protocolName: string | null;
    modality: string | null;
    studyDate: string | null;
    bodyPartExamined: string | null;
    seriesNumber: number | null;
    instanceNumber: number | null;
    sliceThickness: number | null;
    rows: number | null;
    columns: number | null;
    imagePositionPatient: number[] | null;
    dicomPatientName: string | null;
    dicomPatientId: string | null;
}

export interface PatientIdentityForMismatchCheck {
    fullName: string;
    socialName: string | null;
    cpf: string;
}

const DICOM_MAGIC = 'DICM';

export function hasDicomPreamble(buffer: Buffer): boolean {
    return buffer.byteLength >= 132 && buffer.toString('ascii', 128, 132) === DICOM_MAGIC;
}

function cleanText(value: string | undefined, maxLength: number): string | null {
    if (!value) {
        return null;
    }
    const cleaned = Array.from(value)
        .map((character) => {
            const code = character.charCodeAt(0);
            return code < 32 || code === 127 ? ' ' : character;
        })
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned.length > 0 ? cleaned.slice(0, maxLength) : null;
}

function parseInteger(value: string | undefined): number | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim().split('\\')[0]?.trim();
    if (!trimmed) {
        return null;
    }
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isFinite(parsed) ? parsed : null;
}

function parseFloatValue(value: string | undefined): number | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim().split('\\')[0]?.trim();
    if (!trimmed) {
        return null;
    }
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
}

function parseImagePositionPatient(value: string | undefined): number[] | null {
    if (!value) {
        return null;
    }
    const values = value
        .split('\\')
        .map((item) => Number.parseFloat(item.trim()))
        .filter((item) => Number.isFinite(item));
    return values.length >= 3 ? values.slice(0, 3) : null;
}

function parseDicomDate(value: string | undefined): string | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim();
    if (!/^\d{8}$/.test(trimmed)) {
        return null;
    }
    const year = Number(trimmed.slice(0, 4));
    const month = Number(trimmed.slice(4, 6));
    const day = Number(trimmed.slice(6, 8));
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return null;
    }
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
}

export function parseDicomInstanceMetadata(buffer: Buffer): ParsedDicomInstanceMetadata {
    if (!hasDicomPreamble(buffer)) {
        throw new Error('Arquivo não possui cabeçalho DICOM (DICM).');
    }
    const dataSet = dicomParser.parseDicom(buffer);
    const studyInstanceUid = cleanText(dataSet.string('x0020000d'), 64);
    const seriesInstanceUid = cleanText(dataSet.string('x0020000e'), 64);
    const sopInstanceUid = cleanText(dataSet.string('x00080018'), 64);

    if (!studyInstanceUid || !seriesInstanceUid || !sopInstanceUid) {
        throw new Error('DICOM sem identificadores obrigatórios de estudo/série/instância.');
    }
    if (!dataSet.elements.x7fe00010) {
        throw new Error('DICOM sem dados de imagem (PixelData).');
    }

    return {
        studyInstanceUid,
        seriesInstanceUid,
        sopInstanceUid,
        studyDescription: cleanText(dataSet.string('x00081030'), 255),
        seriesDescription: cleanText(dataSet.string('x0008103e'), 255),
        protocolName: cleanText(dataSet.string('x00181030'), 255),
        modality: cleanText(dataSet.string('x00080060'), 16),
        studyDate: parseDicomDate(dataSet.string('x00080020')),
        bodyPartExamined: cleanText(dataSet.string('x00180015'), 64),
        seriesNumber: parseInteger(dataSet.string('x00200011')),
        instanceNumber: parseInteger(dataSet.string('x00200013')),
        sliceThickness: parseFloatValue(dataSet.string('x00180050')),
        rows: dataSet.uint16('x00280010') ?? null,
        columns: dataSet.uint16('x00280011') ?? null,
        imagePositionPatient: parseImagePositionPatient(dataSet.string('x00200032')),
        dicomPatientName: cleanText(dataSet.string('x00100010'), 255),
        dicomPatientId: cleanText(dataSet.string('x00100020'), 64),
    };
}

function normalizeName(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\^/g, ' ')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function meaningfulNameTokens(value: string): string[] {
    const ignored = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
    return normalizeName(value)
        .split(' ')
        .filter((token) => token.length >= 2 && !ignored.has(token));
}

function normalizeId(value: string): string {
    return value.replace(/\D/g, '');
}

export function hasDicomPatientDataMismatch(patient: PatientIdentityForMismatchCheck, dicomPatientName: string | null, dicomPatientId: string | null): boolean {
    if (!dicomPatientName && !dicomPatientId) {
        return false;
    }

    const dicomNameNormalized = dicomPatientName ? normalizeName(dicomPatientName) : '';
    const patientNameTokens = [...meaningfulNameTokens(patient.fullName), ...(patient.socialName ? meaningfulNameTokens(patient.socialName) : [])];
    const dicomNameTokens = new Set(meaningfulNameTokens(dicomPatientName ?? ''));
    const matchedNameTokens = patientNameTokens.filter((token) => dicomNameTokens.has(token));
    const nameMatches =
        dicomNameNormalized.length > 0 &&
        dicomNameNormalized.includes(normalizeName(patient.fullName)) &&
        patientNameTokens.length > 0
            ? true
            : matchedNameTokens.length >= Math.min(2, Math.max(1, new Set(patientNameTokens).size));

    const patientCpfDigits = normalizeId(patient.cpf);
    const dicomIdDigits = normalizeId(dicomPatientId ?? '');
    const idMatches =
        patientCpfDigits.length === 11 &&
        dicomIdDigits.length > 0 &&
        (dicomIdDigits === patientCpfDigits || dicomIdDigits.includes(patientCpfDigits));

    const hasAnyComparableData = dicomNameNormalized.length > 0 || dicomIdDigits.length > 0;
    if (!hasAnyComparableData) {
        return false;
    }
    return !(nameMatches || idMatches);
}
