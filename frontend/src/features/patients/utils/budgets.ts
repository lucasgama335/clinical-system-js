import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { formatCpfMask } from '@/shared/utils/masks';
import type { AuthenticatedUser } from '@/features/auth/types';
import type {
    ApiBudgetContract,
    ApiPatientBudgetDetail,
    ApiPatientBudgetItem,
    ApiPatientBudgetSummary,
    BudgetContractEditableSnapshot,
    BudgetDentalRegion,
    BudgetRichTextDocument,
    BudgetRichTextNode,
    DentalRegionCode,
    PatientBudgetStatus,
} from '../types/budgets';
import type { ApiPatient } from '../types/patient';
import { calculateAge, formatPatientAddress, getPatientDisplayName } from './clinical';

export const BUDGET_STATUS_LABELS: Record<PatientBudgetStatus, string> = {
    pending: 'Em aberto',
    approved: 'Aprovado',
    rejected: 'Reprovado',
};

export const BUDGET_STATUS_BADGE_CLASSES: Record<PatientBudgetStatus, string> = {
    pending:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    approved:
        'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    rejected:
        'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
};

export const DENTAL_REGION_LABELS: Record<DentalRegionCode, string> = {
    maxilla: 'Maxila',
    mandible: 'Mandíbula',
    face: 'Face',
    upper_arch: 'Arcada superior',
    lower_arch: 'Arcada inferior',
    arches: 'Arcadas',
};

export const DENTAL_REGION_OPTIONS: readonly { code: DentalRegionCode; label: string }[] = [
    { code: 'maxilla', label: 'Maxila' },
    { code: 'mandible', label: 'Mandíbula' },
    { code: 'face', label: 'Face' },
    { code: 'upper_arch', label: 'Arcada superior' },
    { code: 'lower_arch', label: 'Arcada inferior' },
    { code: 'arches', label: 'Arcadas' },
];

export function getDentalRegionLabel(region: Pick<BudgetDentalRegion, 'kind' | 'code'>): string {
    return region.kind === 'tooth'
        ? region.code
        : (DENTAL_REGION_LABELS[region.code as DentalRegionCode] ?? region.code);
}

export function formatBudgetRegions(regions: readonly BudgetDentalRegion[]): string {
    if (regions.length === 0) return '—';
    return regions
        .map((region) => (region.kind === 'tooth' ? region.code : getDentalRegionLabel(region)))
        .join(', ');
}

export function formatBudgetDate(value: string | null | undefined): string {
    if (!value) return '—';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return value;
    return `${match[3]}/${match[2]}/${match[1]}`;
}

export function isOdontologicalItem(item: Pick<ApiPatientBudgetItem, 'serviceType'>): boolean {
    return item.serviceType === 'odontologia';
}

export function computeBudgetTotals(items: readonly Pick<ApiPatientBudgetItem, 'totalPriceCents'>[], discountCents: number) {
    const subtotalCents = items.reduce((sum, item) => sum + item.totalPriceCents, 0);
    const safeDiscount = Math.min(Math.max(0, discountCents), subtotalCents);
    return { subtotalCents, discountCents: safeDiscount, totalCents: subtotalCents - safeDiscount };
}

export const CONTRACT_VARIABLE_GROUPS: readonly {
    label: string;
    variables: readonly { key: string; label: string }[];
}[] = [
    {
        label: 'Paciente',
        variables: [
            { key: 'paciente', label: 'Nome completo' },
            { key: 'paciente-cpf', label: 'CPF' },
            { key: 'paciente-rg', label: 'RG' },
            { key: 'paciente-nascimento', label: 'Data de nascimento' },
            { key: 'paciente-idade', label: 'Idade' },
            { key: 'paciente-email', label: 'E-mail' },
            { key: 'paciente-telefone', label: 'Telefone' },
            { key: 'paciente-endereco', label: 'Endereço' },
        ],
    },
    {
        label: 'Responsável',
        variables: [
            { key: 'responsavel-nome', label: 'Nome do responsável' },
            { key: 'responsavel-cpf', label: 'CPF do responsável' },
            { key: 'responsavel-telefone', label: 'Telefone do responsável' },
        ],
    },
    {
        label: 'Profissional',
        variables: [
            { key: 'profissional', label: 'Nome do profissional' },
            { key: 'profissional-cpf', label: 'CPF do profissional' },
            { key: 'profissional-registro', label: 'Registro/Conselho' },
        ],
    },
    {
        label: 'Clínica',
        variables: [
            { key: 'clinica', label: 'Nome da clínica' },
            { key: 'clinica-cnpj', label: 'CNPJ' },
            { key: 'clinica-telefone', label: 'Telefone' },
            { key: 'clinica-endereco', label: 'Endereço' },
        ],
    },
    {
        label: 'Orçamento',
        variables: [
            { key: 'orcamento', label: 'Número do orçamento' },
            { key: 'orcamento-descricao', label: 'Descrição' },
            { key: 'orcamento-data', label: 'Data' },
            { key: 'orcamento-vencimento', label: 'Vencimento' },
            { key: 'orcamento-subtotal', label: 'Subtotal' },
            { key: 'orcamento-desconto', label: 'Desconto' },
            { key: 'orcamento-total', label: 'Valor total' },
            { key: 'orcamento-tratamentos', label: 'Lista de tratamentos' },
            { key: 'orcamento-condicao-pagamento', label: 'Condição de pagamento' },
            { key: 'data-contrato', label: 'Data do contrato' },
            { key: 'data-geracao', label: 'Data de geração' },
        ],
    },
];

export const REQUIRED_CONTRACT_VARIABLES = [
    'paciente',
    'paciente-cpf',
    'paciente-rg',
    'paciente-endereco',
    'profissional',
    'orcamento-total',
] as const;

export const DEFAULT_CONTRACT_TITLE = 'Contrato de Prestação de Serviços Odontológicos';

function textNode(text: string, marks?: BudgetRichTextNode['marks']): BudgetRichTextNode {
    return { type: 'text', text, ...(marks ? { marks } : {}) };
}

function paragraph(text: string): BudgetRichTextNode {
    return { type: 'paragraph', content: [textNode(text)] };
}

function boldLeadParagraph(lead: string, text: string): BudgetRichTextNode {
    return {
        type: 'paragraph',
        content: [textNode(lead, [{ type: 'bold' }]), textNode(text)],
    };
}

function heading(level: 1 | 2 | 3, text: string): BudgetRichTextNode {
    return { type: 'heading', attrs: { level }, content: [textNode(text)] };
}

function bulletList(items: readonly string[]): BudgetRichTextNode {
    return {
        type: 'bulletList',
        content: items.map((item) => ({
            type: 'listItem',
            content: [paragraph(item)],
        })),
    };
}

export const DEFAULT_CONTRACT_CONTENT: BudgetRichTextDocument = {
    type: 'doc',
    content: [
        paragraph(
            'As partes abaixo qualificadas celebram o presente Contrato de Prestação de Serviços Odontológicos, que será regido pelas disposições do Código Civil, do Código de Defesa do Consumidor, do Código de Ética Odontológica e pelas cláusulas e condições a seguir estabelecidas.',
        ),
        boldLeadParagraph(
            'CONTRATANTE: ',
            '%paciente%, portador(a) do CPF nº %paciente-cpf%, RG nº %paciente-rg%, nascido(a) em %paciente-nascimento%, com %paciente-idade% de idade, e-mail %paciente-email%, telefone %paciente-telefone%, residente e domiciliado(a) em %paciente-endereco%.',
        ),
        boldLeadParagraph(
            'CONTRATADA: ',
            '%clinica%, inscrita no CPF/CNPJ nº %clinica-cnpj%, estabelecida em %clinica-endereco%, telefone %clinica-telefone%, neste ato representada por %profissional%, inscrito(a) no CPF nº %profissional-cpf% e registro profissional nº %profissional-registro%.',
        ),

        heading(2, 'DO OBJETO DO CONTRATO'),
        heading(3, 'CLÁUSULA 1ª'),
        paragraph(
            'O presente instrumento tem por objeto a prestação de serviços odontológicos pela CONTRATADA, profissional devidamente habilitada para a realização dos procedimentos descritos no plano de tratamento, orçamento ou anexo vinculado a este contrato, em favor do(a) paciente %paciente%.',
        ),
        paragraph(
            'Descrição do tratamento: %orcamento-tratamentos%, conforme orçamento nº %orcamento% (%orcamento-descricao%).',
        ),
        paragraph(
            'Parágrafo Primeiro: Os serviços contratados serão realizados nas datas e horários previamente agendados entre as partes.',
        ),
        paragraph(
            'Parágrafo Segundo: Caso, durante a avaliação, planejamento ou execução do tratamento, seja constatada a necessidade de procedimentos complementares ou correlatos, estes poderão ser realizados mediante autorização expressa do(a) CONTRATANTE.',
        ),
        paragraph(
            'Parágrafo Terceiro: O(A) CONTRATANTE declara estar ciente das características dos materiais e técnicas empregadas no tratamento, reconhecendo que a durabilidade dos procedimentos poderá variar em razão de fatores biológicos, hábitos pessoais, condições clínicas e do cumprimento das orientações recebidas.',
        ),

        heading(3, 'CLÁUSULA 2ª'),
        paragraph(
            'O(A) CONTRATANTE declara que recebeu todas as informações necessárias sobre o tratamento proposto, incluindo sua finalidade, benefícios, riscos, limitações, desconfortos previsíveis, alternativas terapêuticas e expectativas de resultado.',
        ),
        paragraph(
            'Parágrafo Único: O(A) CONTRATANTE reconhece que não existe garantia absoluta de satisfação ou contentamento com o procedimento, e sim que a CONTRATADA empregará os recursos técnicos adequados e os melhores esforços profissionais para a condução do tratamento.',
        ),

        heading(2, 'DOS CUSTOS E HONORÁRIOS'),
        heading(3, 'CLÁUSULA 3ª'),
        paragraph(
            'Pelos serviços odontológicos descritos neste contrato, o(A) CONTRATANTE pagará à CONTRATADA o valor total de %orcamento-total%, conforme orçamento nº %orcamento% (%orcamento-descricao%), composto por valor de %orcamento-subtotal% e desconto de %orcamento-desconto%, %orcamento-condicao-pagamento%. Os honorários profissionais, valores dos procedimentos, materiais utilizados e demais condições financeiras acima referidas passam a integrar este instrumento para todos os efeitos legais.',
        ),
        paragraph(
            'Parágrafo Primeiro: O(A) CONTRATANTE declara ciência que custos com exames necessários para o prognóstico do tratamento, não estão inclusos nos honorários deste contrato.',
        ),

        heading(2, 'OBRIGAÇÕES DO(A) PACIENTE CONTRATANTE'),
        heading(3, 'CLÁUSULA 4ª'),
        paragraph('São obrigações do(a) CONTRATANTE:'),
        bulletList([
            'Seguir todas as orientações fornecidas pela CONTRATADA antes, durante e após o tratamento;',
            'Informar qualquer desconforto, reação adversa ou intercorrência relacionada ao tratamento;',
            'Fornecer informações completas e verdadeiras sobre seu histórico médico e odontológico;',
            'Manter seus dados cadastrais sempre atualizados;',
            'Comparecer pontualmente às consultas agendadas;',
            'Efetuar os pagamentos conforme as condições acordadas;',
            'Realizar os exames complementares eventualmente solicitados;',
            'Cumprir corretamente prescrições, recomendações e retornos indicados;',
            'Comunicar imediatamente qualquer alteração clínica relevante relacionada ao tratamento.',
        ]),
        paragraph(
            'Parágrafo Primeiro: O não comparecimento às consultas, abandono do tratamento ou descumprimento das orientações profissionais poderá comprometer os resultados esperados, isentando a CONTRATADA de responsabilidade pelos prejuízos decorrentes.',
        ),
        paragraph(
            'Parágrafo Segundo: Em caso de interrupção do tratamento por iniciativa do(a) CONTRATANTE, permanecerão devidos os valores referentes aos procedimentos efetivamente realizados.',
        ),

        heading(2, 'OBRIGAÇÕES DA CONTRATADA'),
        heading(3, 'CLÁUSULA 5ª'),
        paragraph('São obrigações da CONTRATADA:'),
        bulletList([
            'Executar os procedimentos em ambiente adequado, observando as normas sanitárias e de biossegurança;',
            'Empregar técnicas reconhecidas cientificamente e compatíveis com o caso clínico;',
            'Informar previamente o(a) CONTRATANTE acerca dos riscos, benefícios e custos dos procedimentos;',
            'Acompanhar a evolução do tratamento;',
            'Observar os preceitos éticos e legais da profissão;',
            'Preservar o sigilo das informações e documentos do paciente;',
            'Fornecer assistência compatível com o tratamento realizado;',
            'Disponibilizar cópia do prontuário odontológico quando solicitada pelo titular.',
        ]),
        paragraph(
            'Parágrafo Único: A assistência profissional prevista nesta cláusula pressupõe a colaboração do(a) CONTRATANTE e o comparecimento aos retornos indicados.',
        ),

        heading(2, 'DA RESPONSABILIDADE'),
        heading(3, 'CLÁUSULA 6ª'),
        paragraph(
            'A responsabilidade assumida pela CONTRATADA caracteriza-se como obrigação de meio, comprometendo-se a empregar técnicas adequadas, diligência e zelo profissional, sem garantia de resultado específico.',
        ),
        paragraph(
            'Parágrafo Primeiro: A CONTRATADA não responderá por consequências decorrentes da omissão de informações relevantes pelo paciente ou do descumprimento das orientações fornecidas.',
        ),
        paragraph(
            'Parágrafo Segundo: Considera-se falta de colaboração do paciente, dentre outras hipóteses, faltas reiteradas, abandono do tratamento, atrasos excessivos e o descumprimento das recomendações profissionais.',
        ),
        paragraph(
            'Parágrafo Terceiro: A CONTRATADA não será responsabilizada por reações imprevisíveis ou intercorrências inerentes à condição biológica do paciente, desde que observadas as boas práticas profissionais.',
        ),
        paragraph(
            'Parágrafo Quarto: Eventuais defeitos relacionados a materiais, equipamentos ou produtos utilizados serão de responsabilidade dos respectivos fabricantes ou fornecedores, ressalvada comprovada falha de utilização pela CONTRATADA.',
        ),

        heading(2, 'DA PROTEÇÃO DE DADOS'),
        heading(3, 'CLÁUSULA 7ª'),
        paragraph(
            'Em conformidade com a Lei Geral de Proteção de Dados – LGPD (Lei nº 13.709/2018), os dados pessoais coletados serão utilizados exclusivamente para a execução deste contrato, atendimento odontológico e cumprimento de obrigações legais e regulatórias.',
        ),
        paragraph(
            'Parágrafo Único: As partes comprometem-se a observar as disposições da LGPD e adotar medidas razoáveis de proteção e segurança das informações tratadas.',
        ),

        heading(2, 'DA RESCISÃO CONTRATUAL'),
        heading(3, 'CLÁUSULA 8ª'),
        paragraph(
            'O presente contrato poderá ser rescindido por qualquer das partes em caso de descumprimento das obrigações assumidas ou quando houver inviabilidade da continuidade da relação profissional-paciente.',
        ),
        paragraph(
            'Parágrafo Único: A parte que der causa à rescisão responderá pelos prejuízos comprovadamente causados à outra parte.',
        ),

        heading(2, 'DO EQUILÍBRIO CONTRATUAL'),
        heading(3, 'CLÁUSULA 9ª'),
        paragraph(
            'Na hipótese de fatos extraordinários e imprevisíveis que ocasionem desequilíbrio econômico relevante na execução dos serviços, as partes poderão promover a revisão dos valores contratados, observada a legislação aplicável.',
        ),

        heading(2, 'DA ASSINATURA DIGITAL'),
        heading(3, 'CLÁUSULA 10ª'),
        paragraph(
            'As partes reconhecem a validade jurídica da assinatura eletrônica ou digital aposta neste instrumento, produzindo todos os efeitos legais da assinatura manuscrita.',
        ),

        heading(2, 'AUTORIZAÇÃO DE IMAGEM'),
        heading(3, 'CLÁUSULA 11ª'),
        paragraph(
            'O(A) CONTRATANTE autoriza a utilização de registros fotográficos, radiográficos e clínicos relacionados ao tratamento para fins científicos, acadêmicos e educativos, inclusive em meios digitais, desde que preservada sua identidade.',
        ),

        heading(2, 'DO TÍTULO EXECUTIVO EXTRAJUDICIAL'),
        heading(3, 'CLÁUSULA 12ª'),
        paragraph(
            'As partes reconhecem o presente contrato como título executivo extrajudicial, nos termos da legislação processual civil vigente.',
        ),

        heading(2, 'DO FORO'),
        paragraph(
            'Fica eleito o foro da comarca da sede da CONTRATADA, ou outro legalmente competente, para dirimir quaisquer controvérsias oriundas deste contrato.',
        ),
        paragraph(
            'E, por estarem justos e contratados, firmam o presente instrumento eletronicamente na data de %data-contrato%.',
        ),
    ],
};

export function getRichTextPlainText(content: BudgetRichTextDocument | null | undefined): string {
    if (!content) return '';
    const parts: string[] = [];
    const visit = (nodes: BudgetRichTextNode[] | undefined) => {
        if (!nodes) return;
        for (const node of nodes) {
            if (typeof node.text === 'string') parts.push(node.text);
            if (node.content) visit(node.content);
            if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') {
                parts.push('\n');
            }
        }
    };
    visit(content.content);
    return parts.join('');
}

export function extractUsedContractVariables(content: BudgetRichTextDocument): Set<string> {
    const text = getRichTextPlainText(content);
    const used = new Set<string>();
    for (const match of text.matchAll(/%([a-zA-Z0-9_-]+)%/g)) {
        used.add(match[1]);
    }
    return used;
}

export interface ContractValidationIssue {
    field: string;
    label: string;
}

function getStarshipRequiredFieldIssues(input: {
    snapshot: BudgetContractEditableSnapshot;
    guardianRequired: boolean;
}): ContractValidationIssue[] {
    const { snapshot, guardianRequired } = input;
    const issues: ContractValidationIssue[] = [];
    const requireField = (field: string, label: string, value: string | null | undefined) => {
        if (!value || !value.trim()) issues.push({ field, label });
    };
    requireField('snapshot.patient.name', 'Nome do paciente', snapshot.patient.name);
    requireField('snapshot.patient.cpf', 'CPF do paciente', snapshot.patient.cpf);
    requireField('snapshot.patient.rg', 'RG do paciente', snapshot.patient.rg);
    requireField('snapshot.patient.birthDate', 'Data de nascimento do paciente', snapshot.patient.birthDate);
    requireField('snapshot.patient.address', 'Endereço do paciente', snapshot.patient.address);
    if (guardianRequired) {
        requireField('snapshot.guardian.name', 'Nome do responsável', snapshot.guardian.name);
        requireField('snapshot.guardian.cpf', 'CPF do responsável', snapshot.guardian.cpf);
        requireField('snapshot.guardian.phone', 'Telefone do responsável', snapshot.guardian.phone);
    }
    requireField('snapshot.professional.name', 'Nome do profissional', snapshot.professional.name);
    requireField('snapshot.professional.cpf', 'CPF do profissional', snapshot.professional.cpf);
    requireField(
        'snapshot.professional.councilRegistration',
        'Registro do conselho do profissional',
        snapshot.professional.councilRegistration,
    );
    requireField('snapshot.clinic.name', 'Nome da clínica', snapshot.clinic.name);
    requireField('snapshot.clinic.cnpj', 'CNPJ da clínica', snapshot.clinic.cnpj);
    requireField('snapshot.clinic.phone', 'Telefone da clínica', snapshot.clinic.phone);
    requireField('snapshot.clinic.address', 'Endereço da clínica', snapshot.clinic.address);
    return issues;
}

export function validateContractForSave(input: {
    content: BudgetRichTextDocument;
    snapshot: BudgetContractEditableSnapshot;
    guardianRequired: boolean;
}): { missingFields: ContractValidationIssue[]; missingVariables: string[] } {
    const used = extractUsedContractVariables(input.content);
    const missingVariables = REQUIRED_CONTRACT_VARIABLES.filter((key) => !used.has(key));
    const missingFields = getStarshipRequiredFieldIssues({
        snapshot: input.snapshot,
        guardianRequired: input.guardianRequired,
    });
    return { missingFields, missingVariables };
}

export function buildEditableContractSnapshot(input: {
    contract?: ApiBudgetContract | null;
    patient: ApiPatient;
    budget: ApiPatientBudgetDetail;
    currentUser?: AuthenticatedUser | null;
    responsibleProfessionalName: string;
}): BudgetContractEditableSnapshot {
    const { patient, budget, currentUser } = input;
    const isCurrentResponsible =
        currentUser && budget.responsibleProfessional.id === currentUser.id;
    const defaultCouncilRegistration =
        budget.responsibleProfessional.councilRegistration?.trim() ||
        (isCurrentResponsible ? (formatProfessionalCouncilLabel(currentUser) ?? '') : '');
    if (input.contract) {
        const { patient: contractPatient, guardian, professional, clinic } = input.contract.snapshot;
        return {
            patient: {
                name: contractPatient.name,
                cpf: contractPatient.cpf,
                rg: contractPatient.rg,
                birthDate: contractPatient.birthDate,
                email: contractPatient.email,
                phone: contractPatient.phone,
                address: contractPatient.address,
            },
            guardian,
            professional: {
                ...professional,
                councilRegistration:
                    professional.councilRegistration.trim() || defaultCouncilRegistration,
            },
            clinic,
        };
    }
    return {
        patient: {
            name: getPatientDisplayName(patient),
            cpf: formatCpfMask(patient.cpf),
            rg: patient.rg ?? '',
            birthDate: patient.birthDate,
            email: patient.email ?? '',
            phone: patient.phone ?? '',
            address: formatPatientAddress(patient),
        },
        guardian: {
            name: patient.legalGuardianName ?? '',
            cpf: patient.legalGuardianCpf ? formatCpfMask(patient.legalGuardianCpf) : '',
            phone: patient.legalGuardianPhone ?? '',
        },
        professional: {
            name: budget.responsibleProfessional.name || input.responsibleProfessionalName,
            cpf: '',
            councilRegistration: defaultCouncilRegistration,
        },
        clinic: {
            name: CLINIC_NAME,
            cnpj: '',
            phone: '',
            address: CLINIC_ADDRESS === 'Endereço da clínica não configurado' ? '' : CLINIC_ADDRESS,
        },
    };
}

export function isGuardianRequiredForPatient(patient: ApiPatient): boolean {
    const age = calculateAge(patient.birthDate);
    return patient.isIncapable || (age !== null && age < 18);
}

export function getBudgetSummaryCounts(budgets: readonly ApiPatientBudgetSummary[]) {
    return {
        total: budgets.length,
        pending: budgets.filter((b) => b.status === 'pending').length,
        approved: budgets.filter((b) => b.status === 'approved').length,
        rejected: budgets.filter((b) => b.status === 'rejected').length,
    };
}

export function isBudgetFinanciallyPending(
    budget: Pick<ApiPatientBudgetSummary, 'financialOrder'>,
): boolean {
    const order = budget.financialOrder;
    return Boolean(
        order && order.status !== 'cancelled' && order.totalPaidCents < order.grossTotalCents,
    );
}

export function isBudgetFinanciallySettled(
    budget: Pick<ApiPatientBudgetSummary, 'financialOrder'>,
): boolean {
    const order = budget.financialOrder;
    return Boolean(
        order && order.status !== 'cancelled' && order.totalPaidCents >= order.grossTotalCents,
    );
}

export function hasSignedContract(
    budget: Pick<ApiPatientBudgetSummary, 'contract'>,
): boolean {
    return budget.contract?.signature?.status === 'signed';
}
