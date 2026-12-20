import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculateAgeFromIsoDate, createPatientSchema, getTodayClinicIsoDate, isMinorFromIsoDate, patientsListQuerySchema, setPatientAvatarSchema, updatePatientSchema } from '../registration/patients.schemas';
import { VALID_CPF_1, VALID_CPF_2, VALID_CPF_3 } from './factories/patients.factory';

describe('[UNIT TEST]: Módulo de Pacientes - Schemas', () => {
    const baseValidPayload = {
        fullName: '  mARIA   CLARA   dA   sILVA  ',
        cpf: '529.982.247-25',
        birthDate: '1995-05-10',
        biologicalSex: 'female' as const,
        phone: '(79) 99568-8563',
    };

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('[helpers]: getTodayClinicIsoDate, calculateAgeFromIsoDate & isMinorFromIsoDate', () => {
        // 2026-12-15 12:00 BRT (15:00 UTC)
        const refDate = new Date('2026-12-15T15:00:00.000Z');

        it('deve calcular corretamente maioridade na data exata do aniversário de 18 anos e 1 dia antes', () => {
            expect(calculateAgeFromIsoDate('2008-12-15', refDate)).toBe(18);
            expect(isMinorFromIsoDate('2008-12-15', refDate)).toBe(false);

            expect(calculateAgeFromIsoDate('2008-12-16', refDate)).toBe(17);
            expect(isMinorFromIsoDate('2008-12-16', refDate)).toBe(true);
        });

        it('FUSO HORÁRIO (America/Sao_Paulo): deve manter data civil de Brasília entre 21h e 23h59 BRT mesmo quando UTC já virou o dia', () => {
            // 2026-12-16 01:30 UTC === 2026-12-15 22:30 America/Sao_Paulo
            const lateNightBrt = new Date('2026-12-16T01:30:00.000Z');

            expect(getTodayClinicIsoDate(lateNightBrt)).toBe('2026-12-15');
            // 2026-12-16 ainda é amanhã no fuso da clínica -> rejeitada como data futura
            expect(calculateAgeFromIsoDate('2026-12-16', lateNightBrt)).toBeNull();
            // Nascido em 2008-12-16 ainda tem 17 anos às 22h30 BRT de 15/12/2026
            expect(calculateAgeFromIsoDate('2008-12-16', lateNightBrt)).toBe(17);
            expect(isMinorFromIsoDate('2008-12-16', lateNightBrt)).toBe(true);
            // Nascido em 2008-12-15 já completou 18 anos
            expect(calculateAgeFromIsoDate('2008-12-15', lateNightBrt)).toBe(18);
            expect(isMinorFromIsoDate('2008-12-15', lateNightBrt)).toBe(false);
        });

        it('deve validar anos bissextos e rejeitar datas inexistentes, futuras ou anteriores a 1900', () => {
            expect(calculateAgeFromIsoDate('2000-02-29', refDate)).toBe(26);
            expect(calculateAgeFromIsoDate('2025-02-29', refDate)).toBeNull();
            expect(calculateAgeFromIsoDate('2026-12-16', refDate)).toBeNull();
            expect(calculateAgeFromIsoDate('1899-12-31', refDate)).toBeNull();
            expect(calculateAgeFromIsoDate('15/12/2000', refDate)).toBeNull();
        });
    });

    describe('[schema]: createPatientSchema', () => {
        it('deve sanitizar nomes/endereço/ocupação/trabalho, normalizar CPF/telefone/CEP/UF/e-mail e preservar streetNumber, insuranceName e administrativeNotes', () => {
            const parsed = createPatientSchema.parse({
                ...baseValidPayload,
                socialName: '  cLARA   sILVA  ',
                genderIdentity: 'other',
                genderIdentityOther: '  gÊNERO   fLUIDO  ',
                maritalStatus: 'married',
                email: '  Maria.Clara@Clinica.COM.BR  ',
                emergencyContactName: '  aNA   pAULA   sOUZA  ',
                emergencyContactPhone: '(79) 99999-0000',
                zipCode: '49200-000',
                street: '  rUA   dAS   fLORES  ',
                streetNumber: '  12A  ',
                neighborhood: '  bAIRRO   cENTRO  ',
                city: '  eSTÂNCIA  ',
                state: '  se  ',
                coverageType: 'convenio',
                insuranceName: '  SUS  ',
                insuranceCardNumber: '  700000000000000  ',
                insurancePlan: '  pLANO   nACIONAL  ',
                occupation: '  pROFESSORA   uNIVERSITÁRIA  ',
                workplace: '  eSCOLA   mUNICIPAL   cENTRAL  ',
                administrativeNotes: '  Prefere contato via WhatsApp pela manhã.  ',
                spouseName: '  jOÃO   pEDRO  ',
                spouseCpf: '111.444.777-35',
                spouseBirthDate: '1994-03-20',
                spousePhone: '(79) 98888-7777',
            });

            expect(parsed).toMatchObject({
                fullName: 'Maria Clara Da Silva',
                socialName: 'Clara Silva',
                cpf: VALID_CPF_1,
                genderIdentity: 'other',
                genderIdentityOther: 'Gênero Fluido',
                phone: '79995688563',
                email: 'maria.clara@clinica.com.br',
                emergencyContactName: 'Ana Paula Souza',
                emergencyContactPhone: '79999990000',
                zipCode: '49200000',
                street: 'Rua Das Flores',
                streetNumber: '12A',
                neighborhood: 'Bairro Centro',
                city: 'Estância',
                state: 'SE',
                coverageType: 'convenio',
                insuranceName: 'SUS',
                insuranceCardNumber: '700000000000000',
                insurancePlan: 'Plano Nacional',
                occupation: 'Professora Universitária',
                workplace: 'Escola Municipal Central',
                administrativeNotes: 'Prefere contato via WhatsApp pela manhã.',
                spouseName: 'João Pedro',
                spouseCpf: VALID_CPF_2,
                spouseBirthDate: '1994-03-20',
                spousePhone: '79988887777',
                isIncapable: false,
            });
        });

        it('deve converter strings opcionais vazias ou só espaços em null', () => {
            const parsed = createPatientSchema.parse({
                ...baseValidPayload,
                socialName: '   ',
                email: '',
                zipCode: '',
                state: '',
                genderIdentity: '',
                maritalStatus: '',
                spouseCpf: '  ',
                legalGuardianPhone: '',
            });

            expect(parsed.socialName).toBeNull();
            expect(parsed.email).toBeNull();
            expect(parsed.zipCode).toBeNull();
            expect(parsed.state).toBeNull();
            expect(parsed.genderIdentity).toBeNull();
            expect(parsed.maritalStatus).toBeNull();
            expect(parsed.spouseCpf).toBeNull();
            expect(parsed.legalGuardianPhone).toBeNull();
            expect(parsed.coverageType).toBe('particular');
        });

        it('deve rejeitar CPF inválido (dígito verificador incorreto ou sequência repetida) no paciente, cônjuge e responsável legal', () => {
            expect(createPatientSchema.safeParse({ ...baseValidPayload, cpf: '111.111.111-11' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, cpf: '529.982.247-99' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, spouseCpf: '999.999.999-99' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, legalGuardianCpf: '123.456.789-00' }).success).toBe(false);
        });

        it('deve exigir insuranceName e insuranceCardNumber quando coverageType for convenio', () => {
            const missingInsurance = createPatientSchema.safeParse({
                ...baseValidPayload,
                coverageType: 'convenio',
            });

            expect(missingInsurance.success).toBe(false);
            if (!missingInsurance.success) {
                const paths = missingInsurance.error.issues.map((issue) => issue.path[0]);
                expect(paths).toContain('insuranceName');
                expect(paths).toContain('insuranceCardNumber');
            }
        });

        it('deve exigir dados obrigatórios do responsável legal para paciente menor de 18 anos', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            const minorWithoutGuardian = createPatientSchema.safeParse({
                ...baseValidPayload,
                birthDate: '2012-04-10',
            });

            expect(minorWithoutGuardian.success).toBe(false);
            if (!minorWithoutGuardian.success) {
                const paths = minorWithoutGuardian.error.issues.map((issue) => issue.path[0]);
                expect(paths).toEqual(expect.arrayContaining(['legalGuardianName', 'legalGuardianRelationship', 'legalGuardianPhone']));
            }

            const minorWithGuardian = createPatientSchema.safeParse({
                ...baseValidPayload,
                birthDate: '2012-04-10',
                legalGuardianName: '  fERNANDA   sOUZA  ',
                legalGuardianRelationship: '  mÃE  ',
                legalGuardianCpf: VALID_CPF_3,
                legalGuardianPhone: '(79) 99888-7766',
            });

            expect(minorWithGuardian.success).toBe(true);
            if (minorWithGuardian.success) {
                expect(minorWithGuardian.data.legalGuardianName).toBe('Fernanda Souza');
                expect(minorWithGuardian.data.legalGuardianRelationship).toBe('Mãe');
                expect(minorWithGuardian.data.legalGuardianPhone).toBe('79998887766');
            }
        });

        it('deve exigir dados obrigatórios do responsável legal quando isIncapable for true mesmo para maior de 18 anos', () => {
            const result = createPatientSchema.safeParse({
                ...baseValidPayload,
                isIncapable: true,
            });

            expect(result.success).toBe(false);
            if (!result.success) {
                const paths = result.error.issues.map((issue) => issue.path[0]);
                expect(paths).toEqual(expect.arrayContaining(['legalGuardianName', 'legalGuardianRelationship', 'legalGuardianPhone']));
            }
        });

        it('deve rejeitar UF inválida, CEP incompleto, telefone fora da faixa e data futura', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            expect(createPatientSchema.safeParse({ ...baseValidPayload, state: 'XX' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, zipCode: '49200-00' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, phone: '12345' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, phone: '799999999999' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, birthDate: '2026-12-20' }).success).toBe(false);
            expect(createPatientSchema.safeParse({ ...baseValidPayload, email: 'email-invalido' }).success).toBe(false);
        });
    });

    describe('[schema]: updatePatientSchema', () => {
        it('deve rejeitar objeto vazio ou contendo apenas expectedUpdatedAt exigindo ao menos um campo atualizável', () => {
            const emptyResult = updatePatientSchema.safeParse({});
            expect(emptyResult.success).toBe(false);
            if (!emptyResult.success) {
                expect(emptyResult.error.issues[0].message).toBe('Nenhum campo foi enviado para atualização.');
            }

            const onlyVersionResult = updatePatientSchema.safeParse({
                expectedUpdatedAt: '2026-12-15T15:00:00.000Z',
            });
            expect(onlyVersionResult.success).toBe(false);
            if (!onlyVersionResult.success) {
                expect(onlyVersionResult.error.issues[0].message).toBe('Nenhum campo foi enviado para atualização.');
            }
        });

        it('deve aceitar atualização parcial com expectedUpdatedAt (coergido para Date) e limpeza de campos opcionais', () => {
            const parsed = updatePatientSchema.parse({
                expectedUpdatedAt: '2026-12-15T15:00:00.000Z',
                phone: '(79) 99123-4567',
                email: '',
                city: '  aRACAJU  ',
                occupation: null,
            });

            expect(parsed).toEqual({
                expectedUpdatedAt: new Date('2026-12-15T15:00:00.000Z'),
                phone: '79991234567',
                email: null,
                city: 'Aracaju',
                occupation: null,
            });
        });

        it('deve rejeitar expectedUpdatedAt malformado e CPF inválido em atualização parcial', () => {
            expect(updatePatientSchema.safeParse({ expectedUpdatedAt: 'nao-e-data', city: 'Estância' }).success).toBe(false);
            expect(updatePatientSchema.safeParse({ cpf: '000.000.000-00' }).success).toBe(false);
        });
    });

    describe('[schema]: patientsListQuerySchema', () => {
        it('deve aplicar paginação padrão e aceitar filtros válidos até o teto LGPD de 50 itens por página', () => {
            expect(patientsListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });

            const parsed = patientsListQuerySchema.parse({
                page: '2',
                limit: '50',
                search: '  Maria  ',
                coverageType: 'convenio',
                startDate: '2026-01-01T00:00:00.000Z',
                endDate: '2026-12-31T23:59:59.999Z',
            });

            expect(parsed.page).toBe(2);
            expect(parsed.limit).toBe(50);
            expect(parsed.search).toBe('Maria');
            expect(parsed.coverageType).toBe('convenio');
            expect(parsed.startDate).toBeInstanceOf(Date);
            expect(parsed.endDate).toBeInstanceOf(Date);
        });

        it('LGPD / anti-scraping: deve rejeitar limit acima de 50, search acima de 120 chars, coverageType inválido e page acima de 200', () => {
            expect(patientsListQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
            expect(patientsListQuerySchema.safeParse({ search: 'a'.repeat(121) }).success).toBe(false);
            expect(patientsListQuerySchema.safeParse({ coverageType: 'sus' }).success).toBe(false);
            expect(patientsListQuerySchema.safeParse({ page: 201 }).success).toBe(false);
        });
    });

    describe('[schema]: setPatientAvatarSchema', () => {
        it('deve aceitar somente objeto estrito com uploadId em formato UUID', () => {
            expect(setPatientAvatarSchema.safeParse({ uploadId: '550e8400-e29b-41d4-a716-446655440000' }).success).toBe(true);

            for (const payload of [
                {},
                { uploadId: '' },
                { uploadId: 'nao-e-uuid' },
                { uploadId: 123 },
                { uploadId: '550e8400-e29b-41d4-a716-446655440000', extra: true },
                null,
            ]) {
                expect(setPatientAvatarSchema.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
            }
        });
    });
});
