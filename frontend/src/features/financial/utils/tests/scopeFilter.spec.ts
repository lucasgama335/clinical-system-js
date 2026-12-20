import { describe, expect, it } from 'vitest';
import { matchesProfessionalOrDepartmentScope } from '../scopeFilter';

describe('[UNIT TEST]: filtro de escopo por profissional ou departamento', () => {
    const emptyEntity = { departments: [], professionals: [] };

    it('libera entidades sem vínculos', () => {
        expect(matchesProfessionalOrDepartmentScope(emptyEntity, { professionalIds: ['p1'] })).toBe(
            true,
        );
    });

    it('libera quando o contexto não restringe escopo', () => {
        const entity = {
            departments: [{ id: 'd1', name: 'Clínica' }],
            professionals: [{ id: 'p1', name: 'Dra. Ana' }],
        };
        expect(matchesProfessionalOrDepartmentScope(entity, {})).toBe(true);
        expect(
            matchesProfessionalOrDepartmentScope(entity, {
                professionalIds: [],
                departmentIds: [''],
            }),
        ).toBe(true);
    });

    it('libera quando há profissional correspondente', () => {
        const entity = {
            departments: [{ id: 'd1', name: 'Clínica' }],
            professionals: [{ id: 'p1', name: 'Dra. Ana' }],
        };
        expect(
            matchesProfessionalOrDepartmentScope(entity, {
                professionalIds: ['p2', 'p1'],
                departmentIds: ['d9'],
            }),
        ).toBe(true);
    });

    it('libera quando há departamento correspondente', () => {
        const entity = {
            departments: [{ id: 'd1', name: 'Clínica' }],
            professionals: [{ id: 'p1', name: 'Dra. Ana' }],
        };
        expect(
            matchesProfessionalOrDepartmentScope(entity, {
                professionalIds: ['p9'],
                departmentIds: ['d1'],
            }),
        ).toBe(true);
    });

    it('bloqueia quando nenhum vínculo corresponde ao contexto', () => {
        const entity = {
            departments: [{ id: 'd1', name: 'Clínica' }],
            professionals: [{ id: 'p1', name: 'Dra. Ana' }],
        };
        expect(
            matchesProfessionalOrDepartmentScope(entity, {
                professionalIds: ['p9'],
                departmentIds: ['d9'],
            }),
        ).toBe(false);
        expect(matchesProfessionalOrDepartmentScope(entity, { professionalIds: ['p9'] })).toBe(
            false,
        );
    });
});
