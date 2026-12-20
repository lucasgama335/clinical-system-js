import { describe, expect, it } from 'vitest';
import type { OdontogramTeethMap } from '../../types';
import {
    createDefaultSurfaces,
    createDefaultToothData,
    DECIDUOUS_QUADRANTS,
    getQuadrantsForDentition,
    getToothAnatomicalName,
    getToothData,
    isAnteriorTooth,
    isToothClean,
    normalizeTeethMap,
    PATIENT_TOOLS_LIST,
    PERMANENT_QUADRANTS,
    summarizeOdontogram,
} from '../odontogram';

describe('[UNIT TEST]: odontograma', () => {
    it('retorna os quadrantes conforme a dentição', () => {
        expect(getQuadrantsForDentition('permanent')).toBe(PERMANENT_QUADRANTS);
        expect(getQuadrantsForDentition('deciduous')).toBe(DECIDUOUS_QUADRANTS);
        expect(DECIDUOUS_QUADRANTS.upperRight).toEqual(['55', '54', '53', '52', '51']);
    });

    it('gera o nome anatômico do dente pelo código FDI', () => {
        expect(getToothAnatomicalName('11')).toBe('Incisivo central superior direito');
        expect(getToothAnatomicalName('28')).toBe('Terceiro molar superior esquerdo');
        expect(getToothAnatomicalName('55')).toBe('Segundo molar decíduo superior direito');
        expect(getToothAnatomicalName('36')).toBe('Primeiro molar inferior esquerdo');
        expect(getToothAnatomicalName('9')).toBe('Dente 9');
        expect(getToothAnatomicalName('99')).toBe('Dente 99');
        expect(getToothAnatomicalName('10')).toBe('Dente 10');
    });

    it('identifica dentes anteriores', () => {
        expect(isAnteriorTooth('13')).toBe(true);
        expect(isAnteriorTooth('53')).toBe(true);
        expect(isAnteriorTooth('14')).toBe(false);
        expect(isAnteriorTooth('55')).toBe(false);
    });

    it('cria estruturas padrão hígidas', () => {
        const surfaces = createDefaultSurfaces();
        expect(surfaces).toEqual({
            occlusal: 'healthy',
            vestibular: 'healthy',
            lingual: 'healthy',
            mesial: 'healthy',
            distal: 'healthy',
        });

        const tooth = createDefaultToothData();
        expect(tooth).toEqual({ status: 'present', surfaces, notes: null });
        expect(isToothClean(tooth)).toBe(true);
        expect(getToothData({}, '11')).toEqual(tooth);
    });

    it('considera sujo qualquer alteração de status, face ou observação', () => {
        const clean = createDefaultToothData();
        expect(isToothClean({ ...clean, status: 'missing' })).toBe(false);
        expect(
            isToothClean({
                ...clean,
                surfaces: { ...clean.surfaces, occlusal: 'caries' },
            }),
        ).toBe(false);
        expect(isToothClean({ ...clean, notes: 'Observação' })).toBe(false);
        expect(isToothClean({ ...clean, notes: '   ' })).toBe(true);
    });

    it('normaliza o mapa removendo dentes sem alterações e ordenando códigos', () => {
        const teeth: OdontogramTeethMap = {
            '41': {
                status: 'present',
                surfaces: { ...createDefaultSurfaces(), occlusal: 'caries' },
                notes: '  lesão oclusal  ',
            },
            '11': createDefaultToothData(),
            '31': {
                status: 'missing',
                surfaces: createDefaultSurfaces(),
                notes: '   ',
            },
            '21': {
                status: 'present',
                surfaces: createDefaultSurfaces(),
                notes: '  ',
            },
        };

        const normalized = normalizeTeethMap(teeth);
        expect(Object.keys(normalized)).toEqual(['31', '41']);
        expect(normalized['31']).toEqual({
            status: 'missing',
            surfaces: createDefaultSurfaces(),
            notes: null,
        });
        expect(normalized['41'].notes).toBe('lesão oclusal');
    });

    it('resume os dentes alterados com faces modificadas', () => {
        const teeth: OdontogramTeethMap = {
            '41': {
                status: 'present',
                surfaces: {
                    ...createDefaultSurfaces(),
                    occlusal: 'caries',
                    distal: 'restoration',
                },
                notes: '  lesão  ',
            },
            '11': createDefaultToothData(),
            '31': {
                status: 'missing',
                surfaces: createDefaultSurfaces(),
                notes: null,
            },
        };

        const summary = summarizeOdontogram(teeth);
        expect(summary).toHaveLength(2);
        expect(summary[0]).toMatchObject({
            code: '31',
            name: 'Incisivo central inferior esquerdo',
            status: 'missing',
            changedSurfaces: [],
            notes: null,
        });
        expect(summary[1]).toMatchObject({
            code: '41',
            name: 'Incisivo central inferior direito',
            status: 'present',
            notes: 'lesão',
        });
        expect(summary[1].changedSurfaces).toEqual([
            { surface: 'occlusal', condition: 'caries' },
            { surface: 'distal', condition: 'restoration' },
        ]);
    });

    it('lista as ferramentas do prontuário', () => {
        expect(PATIENT_TOOLS_LIST.map((tool) => tool.slug)).toEqual([
            'odontograma',
            'antropometria',
        ]);
    });
});
