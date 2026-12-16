import { ARGON2_HASH_OPTIONS } from '@/common/infra/providers/hash.provider';
import { DatabaseType } from '@/database';
import { departments, patients, userDepartments, users } from '@/database/schema';
import argon2 from 'argon2';
import { inArray } from 'drizzle-orm';

export const MOCK_DEFAULT_PASSWORD = 'testemock@123';

export interface MockUserDefinition {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    departments: readonly string[];
}

export interface MockPatientSeedInput {
    fullName: string;
    socialName: string | null;
    cpf: string;
    birthDate: string;
    biologicalSex: 'male' | 'female' | 'intersex';
    genderIdentity: 'cisgender_man' | 'cisgender_woman' | 'transgender_man' | 'transgender_woman' | 'non_binary' | 'other' | 'not_disclosed';
    maritalStatus: 'single' | 'married' | 'common_law_marriage' | 'divorced' | 'widowed' | 'separated' | 'not_informed';
    isIncapable: boolean;
    phone: string;
    email: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    zipCode: string;
    street: string;
    streetNumber: string;
    neighborhood: string;
    city: string;
    state: string;
    coverageType: 'particular' | 'convenio';
    insuranceName: string | null;
    insuranceCardNumber: string | null;
    insurancePlan: string | null;
    occupation: string;
}

export interface MockSeedResult {
    usersTotal: number;
    usersInserted: number;
    departmentLinksInserted: number;
    patientsTotal: number;
    patientsInserted: number;
    defaultPassword: string;
}

function generateValidCpf(baseNineDigits: string): string {
    const digits = baseNineDigits.split('').map(Number);
    if (digits.length !== 9 || digits.some((digit) => Number.isNaN(digit))) {
        throw new Error(`Base inválida para geração de CPF mock: ${baseNineDigits}`);
    }

    const firstSum = digits.reduce((acc, digit, index) => acc + digit * (10 - index), 0);
    const firstRemainder = firstSum % 11;
    const firstCheckDigit = firstRemainder < 2 ? 0 : 11 - firstRemainder;

    const tenDigits = [...digits, firstCheckDigit];
    const secondSum = tenDigits.reduce((acc, digit, index) => acc + digit * (11 - index), 0);
    const secondRemainder = secondSum % 11;
    const secondCheckDigit = secondRemainder < 2 ? 0 : 11 - secondRemainder;

    return `${baseNineDigits}${firstCheckDigit}${secondCheckDigit}`;
}

export const MOCK_USERS: readonly MockUserDefinition[] = [
    { firstName: 'Ana', lastName: 'Carolina Mendes', email: 'ana.mendes.mock@clinica.test', phone: '11991010001', departments: ['Cardiologia', 'Clínica Médica'] },
    { firstName: 'Bruno', lastName: 'Henrique Costa', email: 'bruno.costa.mock@clinica.test', phone: '11991010002', departments: ['Ortopedia'] },
    { firstName: 'Camila', lastName: 'Ferreira Rocha', email: 'camila.rocha.mock@clinica.test', phone: '11991010003', departments: ['Dermatologia'] },
    { firstName: 'Daniel', lastName: 'Almeida Ribeiro', email: 'daniel.ribeiro.mock@clinica.test', phone: '11991010004', departments: ['Neurologia'] },
    { firstName: 'Eduarda', lastName: 'Santos Lima', email: 'eduarda.lima.mock@clinica.test', phone: '11991010005', departments: ['Pediatria', 'Clínico Generalista'] },
    { firstName: 'Felipe', lastName: 'Oliveira Martins', email: 'felipe.martins.mock@clinica.test', phone: '11991010006', departments: ['Endocrinologia'] },
    { firstName: 'Gabriela', lastName: 'Nunes Teixeira', email: 'gabriela.teixeira.mock@clinica.test', phone: '11991010007', departments: ['Ginecologia E Obstetrícia'] },
    { firstName: 'Henrique', lastName: 'Barbosa Azevedo', email: 'henrique.azevedo.mock@clinica.test', phone: '11991010008', departments: ['Psiquiatria'] },
    { firstName: 'Isabela', lastName: 'Duarte Campos', email: 'isabela.campos.mock@clinica.test', phone: '11991010009', departments: ['Psicologia', 'Psicopedagogia'] },
    { firstName: 'João', lastName: 'Pedro Carvalho', email: 'joao.carvalho.mock@clinica.test', phone: '11991010010', departments: ['Nutrição', 'Medicina Do Esporte'] },
    { firstName: 'Karina', lastName: 'Moraes Freitas', email: 'karina.freitas.mock@clinica.test', phone: '11991010011', departments: ['Enfermagem'] },
    { firstName: 'Lucas', lastName: 'Batista Correia', email: 'lucas.correia.mock@clinica.test', phone: '11991010012', departments: ['Oftalmologia'] },
    { firstName: 'Mariana', lastName: 'Dias Monteiro', email: 'mariana.monteiro.mock@clinica.test', phone: '11991010013', departments: ['Otorrinolaringologia'] },
    { firstName: 'Natália', lastName: 'Cardoso Vieira', email: 'natalia.vieira.mock@clinica.test', phone: '11991010014', departments: ['Geriatria', 'Clínica Médica'] },
    { firstName: 'Otávio', lastName: 'Gomes Peixoto', email: 'otavio.peixoto.mock@clinica.test', phone: '11991010015', departments: ['Urologia'] },
    { firstName: 'Patrícia', lastName: 'Rezende Farias', email: 'patricia.farias.mock@clinica.test', phone: '11991010016', departments: ['Gastroenterologia'] },
    { firstName: 'Rafael', lastName: 'Nogueira Tavares', email: 'rafael.tavares.mock@clinica.test', phone: '11991010017', departments: ['Pneumologia'] },
    { firstName: 'Sofia', lastName: 'Pires Machado', email: 'sofia.machado.mock@clinica.test', phone: '11991010018', departments: ['Reumatologia'] },
    { firstName: 'Thiago', lastName: 'Moreira Borges', email: 'thiago.borges.mock@clinica.test', phone: '11991010019', departments: ['Odontologia'] },
    { firstName: 'Vanessa', lastName: 'Cavalcanti Souza', email: 'vanessa.souza.mock@clinica.test', phone: '11991010020', departments: ['Angiologia', 'Hematologia'] },
] as const;

const RAW_MOCK_PATIENT_PROFILES: readonly {
    fullName: string;
    socialName?: string;
    cpfBase: string;
    birthDate: string;
    biologicalSex: 'male' | 'female';
    maritalStatus: MockPatientSeedInput['maritalStatus'];
    coverageType: 'particular' | 'convenio';
    insuranceName?: string;
    insurancePlan?: string;
    occupation: string;
    city: string;
    state: string;
}[] = [
    {
        fullName: 'Adriana Almeida Santos',
        cpfBase: '412589630',
        birthDate: '1985-03-14',
        biologicalSex: 'female',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'Unimed',
        insurancePlan: 'Executivo',
        occupation: 'Analista Financeiro',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Bernardo Augusto Ferreira',
        cpfBase: '528963147',
        birthDate: '1978-07-22',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'particular',
        occupation: 'Engenheiro Civil',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Carla Beatriz Rodrigues',
        cpfBase: '634125870',
        birthDate: '1992-11-05',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'convenio',
        insuranceName: 'Bradesco Saúde',
        insurancePlan: 'Top Nacional',
        occupation: 'Designer Gráfica',
        city: 'Campinas',
        state: 'SP',
    },
    {
        fullName: 'Diego César Oliveira',
        cpfBase: '741852963',
        birthDate: '1989-01-19',
        biologicalSex: 'male',
        maritalStatus: 'common_law_marriage',
        coverageType: 'convenio',
        insuranceName: 'SulAmérica',
        insurancePlan: 'Especial 100',
        occupation: 'Desenvolvedor de Software',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Eliane Cristina Souza',
        cpfBase: '852963741',
        birthDate: '1964-09-28',
        biologicalSex: 'female',
        maritalStatus: 'widowed',
        coverageType: 'convenio',
        insuranceName: 'Amil',
        insurancePlan: 'S450',
        occupation: 'Professora Aposentada',
        city: 'Santo André',
        state: 'SP',
    },
    {
        fullName: 'Fábio Eduardo Nascimento',
        cpfBase: '963741852',
        birthDate: '1995-05-11',
        biologicalSex: 'male',
        maritalStatus: 'single',
        coverageType: 'particular',
        occupation: 'Representante Comercial',
        city: 'São Bernardo do Campo',
        state: 'SP',
    },
    {
        fullName: 'Giovana Fernanda Lima',
        socialName: 'Gio Lima',
        cpfBase: '159357486',
        birthDate: '1998-12-03',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'convenio',
        insuranceName: 'Porto Seguro Saúde',
        insurancePlan: 'Prata',
        occupation: 'Publicitária',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Heitor Gabriel Barbosa',
        cpfBase: '246813579',
        birthDate: '1972-04-09',
        biologicalSex: 'male',
        maritalStatus: 'divorced',
        coverageType: 'convenio',
        insuranceName: 'Unimed',
        insurancePlan: 'Básico',
        occupation: 'Contador',
        city: 'Osasco',
        state: 'SP',
    },
    {
        fullName: 'Ingrid Helena Castro',
        cpfBase: '357951482',
        birthDate: '1983-08-17',
        biologicalSex: 'female',
        maritalStatus: 'married',
        coverageType: 'particular',
        occupation: 'Arquiteta',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Júlio Henrique Cardoso',
        cpfBase: '468259137',
        birthDate: '1969-10-25',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'NotreDame Intermédica',
        insurancePlan: 'Advance 600',
        occupation: 'Administrador',
        city: 'Guarulhos',
        state: 'SP',
    },
    {
        fullName: 'Kelly Juliana Moraes',
        cpfBase: '579136842',
        birthDate: '1991-06-30',
        biologicalSex: 'female',
        maritalStatus: 'common_law_marriage',
        coverageType: 'convenio',
        insuranceName: 'Bradesco Saúde',
        insurancePlan: 'Efetivo',
        occupation: 'Farmacêutica',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Leonardo Lucas Pereira',
        cpfBase: '681427935',
        birthDate: '2001-02-14',
        biologicalSex: 'male',
        maritalStatus: 'single',
        coverageType: 'particular',
        occupation: 'Estudante Universitário',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Marcela Natália Araújo',
        cpfBase: '792518364',
        birthDate: '1987-07-08',
        biologicalSex: 'female',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'SulAmérica',
        insurancePlan: 'Exato',
        occupation: 'Enfermeira',
        city: 'São Caetano do Sul',
        state: 'SP',
    },
    {
        fullName: 'Nelson Octávio Ribeiro',
        cpfBase: '814725369',
        birthDate: '1958-11-21',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'Prevent Senior',
        insurancePlan: 'Mais',
        occupation: 'Comerciante',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Olívia Patrícia Gomes',
        cpfBase: '925836147',
        birthDate: '1994-04-16',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'particular',
        occupation: 'Advogada',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Paulo Ricardo Teixeira',
        cpfBase: '135792468',
        birthDate: '1976-09-02',
        biologicalSex: 'male',
        maritalStatus: 'divorced',
        coverageType: 'convenio',
        insuranceName: 'Amil',
        insurancePlan: 'Fácil S80',
        occupation: 'Motorista Executivo',
        city: 'Barueri',
        state: 'SP',
    },
    {
        fullName: 'Quitéria Raquel Monteiro',
        cpfBase: '258741369',
        birthDate: '1962-01-29',
        biologicalSex: 'female',
        maritalStatus: 'widowed',
        coverageType: 'convenio',
        insuranceName: 'Unimed',
        insurancePlan: 'Pleno',
        occupation: 'Costureira',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Renato Sérgio Carvalho',
        cpfBase: '369258147',
        birthDate: '1981-12-12',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'particular',
        occupation: 'Empresário',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Sabrina Tatiane Dias',
        cpfBase: '482619375',
        birthDate: '1996-08-23',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'convenio',
        insuranceName: 'Porto Seguro Saúde',
        insurancePlan: 'Bronze',
        occupation: 'Jornalista',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Tiago Vinícius Martins',
        cpfBase: '591738246',
        birthDate: '1990-05-07',
        biologicalSex: 'male',
        maritalStatus: 'common_law_marriage',
        coverageType: 'convenio',
        insuranceName: 'Bradesco Saúde',
        insurancePlan: 'Preferencial Plus',
        occupation: 'Fisioterapeuta',
        city: 'Jundiaí',
        state: 'SP',
    },
    {
        fullName: 'Úrsula Viviane Campos',
        cpfBase: '617283945',
        birthDate: '1975-03-19',
        biologicalSex: 'female',
        maritalStatus: 'separated',
        coverageType: 'particular',
        occupation: 'Psicopedagoga',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Vitor Alexandre Nogueira',
        cpfBase: '728394615',
        birthDate: '1984-10-04',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'SulAmérica',
        insurancePlan: 'Clássico',
        occupation: 'Gerente de Operações',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Wanessa Yasmin Freitas',
        cpfBase: '839461725',
        birthDate: '1999-07-15',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'convenio',
        insuranceName: 'NotreDame Intermédica',
        insurancePlan: 'Smart 400',
        occupation: 'Assistente Administrativo',
        city: 'Diadema',
        state: 'SP',
    },
    {
        fullName: 'Xavier Yuri Correia',
        cpfBase: '946172835',
        birthDate: '1971-06-01',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'particular',
        occupation: 'Consultor Tributário',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Yara Zuleica Batista',
        cpfBase: '164829375',
        birthDate: '1955-02-27',
        biologicalSex: 'female',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'Prevent Senior',
        insurancePlan: 'Tradicional',
        occupation: 'Aposentada',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Zeca Antônio Machado',
        socialName: 'Antônio Machado',
        cpfBase: '275938461',
        birthDate: '1967-11-18',
        biologicalSex: 'male',
        maritalStatus: 'divorced',
        coverageType: 'convenio',
        insuranceName: 'Amil',
        insurancePlan: 'S380',
        occupation: 'Corretor de Imóveis',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Alice Beatriz Peixoto',
        cpfBase: '386149275',
        birthDate: '2003-04-22',
        biologicalSex: 'female',
        maritalStatus: 'single',
        coverageType: 'particular',
        occupation: 'Estagiária de Direito',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Caio Danilo Tavares',
        cpfBase: '497258361',
        birthDate: '1988-08-09',
        biologicalSex: 'male',
        maritalStatus: 'single',
        coverageType: 'convenio',
        insuranceName: 'Unimed',
        insurancePlan: 'Especial',
        occupation: 'Veterinário',
        city: 'Sorocaba',
        state: 'SP',
    },
    {
        fullName: 'Débora Estela Borges',
        cpfBase: '518369247',
        birthDate: '1979-12-26',
        biologicalSex: 'female',
        maritalStatus: 'married',
        coverageType: 'convenio',
        insuranceName: 'Bradesco Saúde',
        insurancePlan: 'Nacional Flex',
        occupation: 'Economista',
        city: 'São Paulo',
        state: 'SP',
    },
    {
        fullName: 'Evandro Flávio Cavalcanti',
        cpfBase: '629471385',
        birthDate: '1966-03-03',
        biologicalSex: 'male',
        maritalStatus: 'married',
        coverageType: 'particular',
        occupation: 'Músico Profissional',
        city: 'São Paulo',
        state: 'SP',
    },
];

export const MOCK_PATIENTS: readonly MockPatientSeedInput[] = RAW_MOCK_PATIENT_PROFILES.map((profile, index) => {
    const seq = String(index + 1).padStart(2, '0');
    const isFemale = profile.biologicalSex === 'female';
    return {
        fullName: profile.fullName,
        socialName: profile.socialName ?? null,
        cpf: generateValidCpf(profile.cpfBase),
        birthDate: profile.birthDate,
        biologicalSex: profile.biologicalSex,
        genderIdentity: isFemale ? 'cisgender_woman' : 'cisgender_man',
        maritalStatus: profile.maritalStatus,
        isIncapable: false,
        phone: `1198200${seq.padStart(4, '0')}`,
        email: `paciente${seq}.mock@clinica.test`,
        emergencyContactName: `Contato de ${profile.fullName.split(' ')[0]}`,
        emergencyContactPhone: `1197300${seq.padStart(4, '0')}`,
        zipCode: `01310${seq}0`.slice(0, 8),
        street: `Rua das Acácias`,
        streetNumber: `${100 + index * 12}`,
        neighborhood: 'Bela Vista',
        city: profile.city,
        state: profile.state,
        coverageType: profile.coverageType,
        insuranceName: profile.coverageType === 'convenio' ? (profile.insuranceName ?? null) : null,
        insuranceCardNumber: profile.coverageType === 'convenio' ? `9000${seq}001234` : null,
        insurancePlan: profile.coverageType === 'convenio' ? (profile.insurancePlan ?? null) : null,
        occupation: profile.occupation,
    };
});

export async function runMockSeed(db: DatabaseType, options: { createdById?: string | null } = {}): Promise<MockSeedResult> {
    const createdById = options.createdById ?? null;
    const passwordHash = await argon2.hash(MOCK_DEFAULT_PASSWORD, ARGON2_HASH_OPTIONS);

    const insertedUsers = await db
        .insert(users)
        .values(
            MOCK_USERS.map((item) => ({
                firstName: item.firstName,
                lastName: item.lastName,
                phone: item.phone,
                email: item.email,
                passwordHash,
                isEmailConfirmed: true,
                isSuperUser: false,
                isActive: true,
            })),
        )
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });

    const mockUserEmails = MOCK_USERS.map((item) => item.email);
    const allMockUsers = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(inArray(users.email, mockUserEmails));

    const userIdByEmail = new Map(allMockUsers.map((row) => [row.email, row.id]));

    const requiredDepartmentNames = Array.from(new Set(MOCK_USERS.flatMap((item) => item.departments)));
    const existingDepartments =
        requiredDepartmentNames.length > 0
            ? await db
                  .select({ id: departments.id, name: departments.name })
                  .from(departments)
                  .where(inArray(departments.name, requiredDepartmentNames))
            : [];

    const departmentIdByName = new Map(existingDepartments.map((row) => [row.name.toLowerCase(), row.id]));

    const departmentLinks: { userId: string; departmentId: string; grantedById: string | null }[] = [];
    for (const item of MOCK_USERS) {
        const userId = userIdByEmail.get(item.email);
        if (!userId) {
            continue;
        }
        for (const deptName of item.departments) {
            const departmentId = departmentIdByName.get(deptName.toLowerCase());
            if (!departmentId) {
                continue;
            }
            departmentLinks.push({
                userId,
                departmentId,
                grantedById: createdById,
            });
        }
    }

    const insertedDepartmentLinks =
        departmentLinks.length > 0
            ? await db
                  .insert(userDepartments)
                  .values(departmentLinks)
                  .onConflictDoNothing()
                  .returning({ id: userDepartments.id })
            : [];

    const allMockCpfs = MOCK_PATIENTS.map((patient) => patient.cpf);
    const existingPatients = await db
        .select({ cpf: patients.cpf })
        .from(patients)
        .where(inArray(patients.cpf, allMockCpfs));

    const existingCpfSet = new Set(existingPatients.map((row) => row.cpf));
    const patientsToInsert = MOCK_PATIENTS.filter((patient) => !existingCpfSet.has(patient.cpf));

    const insertedPatients =
        patientsToInsert.length > 0
            ? await db
                  .insert(patients)
                  .values(
                      patientsToInsert.map((patient) => ({
                          ...patient,
                          createdById,
                          updatedById: null,
                      })),
                  )
                  .returning({ id: patients.id })
            : [];

    return {
        usersTotal: MOCK_USERS.length,
        usersInserted: insertedUsers.length,
        departmentLinksInserted: insertedDepartmentLinks.length,
        patientsTotal: MOCK_PATIENTS.length,
        patientsInserted: insertedPatients.length,
        defaultPassword: MOCK_DEFAULT_PASSWORD,
    };
}
