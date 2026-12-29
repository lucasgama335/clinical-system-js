import { HEALTH_COUNCIL_CODES, type HealthCouncilCode } from '@/common/constants/health-councils';
import { ARGON2_HASH_OPTIONS } from '@/common/infra/providers/hash.provider';
import { emailSchema, strongPasswordSchema } from '@/common/schemas/common.schemas';
import { DatabaseType } from '@/database';
import { departments, expenseCategories, paymentMethodFees, paymentMethods, permissionTemplatePermissions, permissionTemplates, permissions, users } from '@/database/schema';
import argon2 from 'argon2';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
export interface RequiredPermissionDefinition {
    code: string;
    description: string;
}
export interface RequiredDepartmentDefinition {
    name: string;
    description: string;
}
export interface RequiredPermissionTemplateDefinition {
    name: string;
    description: string | null;
    permissionCodes: readonly string[];
}
export const REQUIRED_PERMISSIONS: readonly RequiredPermissionDefinition[] = [
    { code: 'users:show', description: 'Listar e visualizar usuários e seus consentimentos' },
    { code: 'users:create', description: 'Cadastrar novos usuários no sistema' },
    { code: 'users:update', description: 'Editar usuários, alterar status da conta e revogar sessões' },
    { code: 'users:change-email', description: 'Alterar o endereço de e-mail de outros usuários' },
    { code: 'users:delete', description: 'Excluir usuários do sistema' },
    { code: 'departments:show', description: 'Listar e visualizar departamentos' },
    { code: 'departments:create', description: 'Criar novos departamentos' },
    { code: 'departments:update', description: 'Editar departamentos e suas permissões vinculadas' },
    { code: 'departments:delete', description: 'Excluir departamentos' },
    { code: 'permissions:show', description: 'Listar e visualizar o catálogo de permissões' },
    { code: 'permission-templates:manage', description: 'Criar, editar e excluir modelos de permissões' },
    { code: 'user-access:show', description: 'Visualizar acessos, permissões e departamentos de um usuário' },
    { code: 'user-access:manage', description: 'Gerenciar permissões concedidas, negadas e departamentos de usuários' },
    { code: 'audit-logs:show', description: 'Consultar registros da trilha de auditoria LGPD' },
    { code: 'notices:show', description: 'Visualizar a listagem e os detalhes dos avisos cadastrados' },
    { code: 'notices:manage', description: 'Criar, editar, ativar, desativar e excluir avisos do sistema' },
    { code: 'dashboard:admin', description: 'Acessar a dashboard administrativa com dados técnicos e de gestão do sistema' },
    { code: 'patients:show', description: 'Listar e visualizar cadastros e prontuários de pacientes com vínculo assistencial ou autorização pontual' },
    { code: 'patients:show-all', description: 'Listar e visualizar cadastros e prontuários de todos os pacientes do sistema' },
    { code: 'patients:create', description: 'Cadastrar novos pacientes no sistema' },
    { code: 'patients:update', description: 'Editar dados cadastrais de pacientes' },
    { code: 'patients:delete', description: 'Excluir cadastros de pacientes' },
    { code: 'patients:grants-manage', description: 'Conceder e revogar autorizações pontuais de acesso ao prontuário de pacientes específicos' },
    { code: 'appointments:show', description: 'Visualizar a própria agenda de atendimentos' },
    { code: 'appointments:show-all', description: 'Visualizar agendamentos de todos os profissionais da clínica' },
    { code: 'appointments:create', description: 'Criar novos agendamentos na agenda' },
    { code: 'appointments:update', description: 'Editar, reagendar e alterar situação de agendamentos' },
    { code: 'appointments:delete', description: 'Excluir agendamentos da agenda' },
    {
        code: 'appointments:grants-manage',
        description: 'Conceder e revogar autorizações de visualização ou gestão de agendas de outros profissionais',
    },
    { code: 'medical-records:show', description: 'Visualizar registros, perfil clínico e eventos clínicos no prontuário de pacientes' },
    { code: 'medical-records:update', description: 'Editar perfil clínico fixo e registros clínicos do prontuário de pacientes' },
    { code: 'medical-records:delete-signed', description: 'Excluir evoluções clínicas e documentos com assinatura digital registrada ou pendente' },
    { code: 'tomographies:show', description: 'Visualizar tomografias e arquivos DICOM no prontuário de pacientes' },
    { code: 'tomographies:upload', description: 'Enviar e importar tomografias DICOM no prontuário de pacientes' },
    { code: 'tomographies:edit', description: 'Editar título e metadados de tomografias no prontuário de pacientes' },
    { code: 'tomographies:delete', description: 'Excluir tomografias importadas do prontuário de pacientes' },
    { code: 'patient-files:show', description: 'Visualizar e baixar arquivos do prontuário de pacientes' },
    { code: 'patient-files:upload', description: 'Enviar arquivos para o prontuário de pacientes' },
    { code: 'patient-files:delete', description: 'Excluir arquivos do prontuário de pacientes' },
    { code: 'clinical-evolutions:show', description: 'Visualizar evoluções clínicas de própria autoria no prontuário' },
    { code: 'clinical-evolutions:show-department', description: 'Visualizar evoluções clínicas próprias e dos departamentos dos quais faz parte' },
    { code: 'clinical-evolutions:show-all', description: 'Visualizar evoluções clínicas de todos os profissionais no prontuário' },
    { code: 'clinical-evolutions:create', description: 'Registrar novas evoluções clínicas (SOAP) no prontuário de pacientes' },
    {
        code: 'clinical-evolutions:create-outside-attendance',
        description: 'Registrar evoluções clínicas mesmo quando o paciente não está marcado como "Em Atendimento" na agenda',
    },
    { code: 'clinical-evolutions:update', description: 'Editar evoluções clínicas de própria autoria no prontuário' },
    { code: 'clinical-evolutions:update-all', description: 'Editar evoluções clínicas de qualquer profissional no prontuário' },
    { code: 'clinical-evolutions:delete', description: 'Excluir evoluções clínicas de própria autoria do prontuário' },
    { code: 'clinical-evolutions:delete-all', description: 'Excluir evoluções clínicas de qualquer profissional do prontuário' },
    {
        code: 'clinical-evolutions:grants-manage',
        description: 'Conceder e revogar autorizações pontuais de leitura de evoluções clínicas (por autor ou departamento, global ou por paciente)',
    },
    { code: 'services:show', description: 'Listar e visualizar o catálogo de serviços clínicos (consultas, exames e procedimentos)' },
    {
        code: 'services:show-all',
        description: 'Selecionar e buscar todos os serviços do catálogo clínico independentemente de vínculo com profissional ou departamento',
    },
    { code: 'services:manage', description: 'Cadastrar, editar e ativar ou desativar serviços no catálogo clínico' },
    {
        code: 'budgets:show',
        description: 'Visualizar, imprimir e baixar PDF de orçamentos vinculados ao usuário, ao profissional responsável, aos profissionais realizantes ou criados por ele',
    },
    { code: 'budgets:manage', description: 'Criar orçamentos e gerenciar orçamentos dos quais é o profissional responsável ou criador, incluindo contrato e assinatura digital' },
    { code: 'budgets:manage-all', description: 'Visualizar e gerenciar todos os orçamentos do paciente independentemente de vínculo de serviço' },
    { code: 'budget-contract-templates:show', description: 'Visualizar e aplicar modelos de contrato na geração de contratos dos orçamentos' },
    { code: 'budget-contract-templates:manage', description: 'Criar, editar, excluir e definir o modelo padrão de contrato dos orçamentos' },
    { code: 'dental-followups:show', description: 'Visualizar o quadro, os cards, as anotações e o histórico do FollowUp Odontológico' },
    { code: 'dental-followups:manage', description: 'Criar e editar serviços, mover etapas, anotar e gerenciar rótulos e laboratórios do FollowUp Odontológico' },
    { code: 'financial:show', description: 'Visualizar apenas os próprios repasses e lançamentos financeiros como profissional' },
    { code: 'financial:show-all', description: 'Visualizar o caixa geral, lançamentos e relatórios financeiros de toda a clínica' },
    { code: 'financial:create', description: 'Criar lançamentos financeiros e registrar recebimentos no caixa ou a partir da agenda' },
    { code: 'financial:update', description: 'Editar lançamentos e pagamentos financeiros existentes' },
    { code: 'financial:delete', description: 'Excluir lançamentos financeiros' },
    { code: 'financial:discount', description: 'Aplicar descontos manuais no fechamento de contas e recebimentos' },
    { code: 'financial:settings-manage', description: 'Configurar meios de pagamento, taxas por parcela e regras de repasse de profissionais' },
    { code: 'financial:payouts-manage', description: 'Gerar, fechar e estornar lotes de repasse de profissionais' },
    { code: 'financial-expenses:show', description: 'Visualizar despesas, contas a pagar, recorrências, parceiros, categorias e fluxo de caixa' },
    { code: 'financial-expenses:manage', description: 'Cadastrar, editar, cancelar e excluir despesas, pagamentos, recorrências, parceiros e categorias de despesa' },
    { code: 'queue:show', description: 'Visualizar filas, senhas do dia e salas de atendimento' },
    { code: 'queue:manage', description: 'Emitir senhas, alterar prioridade e chamar ou rechamar pacientes para salas ou guichês' },
    { code: 'tv-displays:manage', description: 'Cadastrar salas/guichês, configurar painéis de TV, parear e revogar dispositivos' },
    {
        code: 'metrics:show',
        description: 'Acessar a área de Métricas e visualizar indicadores operacionais de agendamentos, atendimentos e evasão',
    },
    {
        code: 'metrics:financial',
        description: 'Visualizar métricas e rankings financeiros na área de Métricas',
    },
    {
        code: 'metrics:patients-inactive',
        description: 'Consultar a listagem nominal de pacientes inativos com dados de contato para reativação',
    },
    { code: 'metrics:export', description: 'Exportar relatórios e planilhas CSV da área de Métricas' },
    { code: 'whatsapp:session-manage', description: 'Conectar, pausar, retomar e configurar a sessão e os limites do WhatsApp da clínica' },
    { code: 'whatsapp:templates-manage', description: 'Criar, editar e desativar templates de mensagens do WhatsApp' },
    { code: 'whatsapp:rules-manage', description: 'Configurar regras automáticas de lembretes e recomendações por WhatsApp' },
    { code: 'whatsapp:campaigns-manage', description: 'Criar, iniciar, pausar e cancelar campanhas de retorno e recomendações por WhatsApp' },
    { code: 'whatsapp:messages-show', description: 'Visualizar o histórico, a fila e as métricas de mensagens do WhatsApp' },
    { code: 'whatsapp:messages-send', description: 'Enviar mensagens de teste pelo WhatsApp da clínica' },
] as const;
const RECEPTION_PERMISSION_TEMPLATE_CODES = [
    'appointments:create',
    'appointments:delete',
    'appointments:show-all',
    'appointments:update',
    'budget-contract-templates:manage',
    'budget-contract-templates:show',
    'budgets:manage',
    'budgets:manage-all',
    'budgets:show',
    'dashboard:admin',
    'financial:create',
    'financial:delete',
    'financial:discount',
    'financial:show-all',
    'financial:update',
    'financial:payouts-manage',
    'medical-records:update',
    'patients:create',
    'patients:delete',
    'patients:grants-manage',
    'patients:show-all',
    'patients:update',
    'queue:manage',
    'queue:show',
] as const;

const MEDICAL_PERMISSION_TEMPLATE_CODES = [
    'appointments:create',
    'appointments:delete',
    'appointments:show',
    'appointments:update',
    'budget-contract-templates:manage',
    'budget-contract-templates:show',
    'budgets:manage',
    'budgets:show',
    'clinical-evolutions:create',
    'clinical-evolutions:delete',
    'clinical-evolutions:show',
    'clinical-evolutions:update',
    'financial:show',
    'medical-records:show',
    'medical-records:update',
    'patient-files:delete',
    'patient-files:show',
    'patient-files:upload',
    'patients:show',
    'patients:update',
    'tomographies:delete',
    'tomographies:edit',
    'tomographies:show',
    'tomographies:upload',
] as const;

const DENTAL_PERMISSION_TEMPLATE_CODES = [...MEDICAL_PERMISSION_TEMPLATE_CODES, 'dental-followups:manage', 'dental-followups:show'] as const;

const COUNCIL_PROFESSION_LABELS: Record<HealthCouncilCode, string> = {
    CRM: 'Médico',
    COREN: 'Enfermeiro',
    CRO: 'Dentista',
    CRP: 'Psicólogo',
    CRN: 'Nutricionista',
    CREFITO: 'Fisioterapeuta e Terapeuta Ocupacional',
    CRF: 'Farmacêutico',
    CRFa: 'Fonoaudiólogo',
    CRBM: 'Biomédico',
    CREF: 'Profissional de Educação Física',
    CRESS: 'Assistente Social',
    CRBio: 'Biólogo',
    CRMV: 'Médico Veterinário',
    CRTR: 'Técnico em Radiologia',
    CRQ: 'Químico',
};

export const REQUIRED_PERMISSION_TEMPLATES: readonly RequiredPermissionTemplateDefinition[] = [
    {
        name: 'Recepção',
        description: null,
        permissionCodes: RECEPTION_PERMISSION_TEMPLATE_CODES,
    },
    {
        name: 'Médico',
        description: null,
        permissionCodes: MEDICAL_PERMISSION_TEMPLATE_CODES,
    },
    {
        name: 'Dentista',
        description: null,
        permissionCodes: DENTAL_PERMISSION_TEMPLATE_CODES,
    },
    ...HEALTH_COUNCIL_CODES.map((code) => ({
        name: `${code} - ${COUNCIL_PROFESSION_LABELS[code]}`,
        description: null,
        permissionCodes: MEDICAL_PERMISSION_TEMPLATE_CODES,
    })),
];

export interface RequiredPaymentMethodDefinition {
    name: string;
    pricingMode: 'cash' | 'installment';
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
}
export interface RequiredExpenseCategoryDefinition {
    name: string;
}
export const REQUIRED_EXPENSE_CATEGORIES: readonly RequiredExpenseCategoryDefinition[] = [
    { name: 'Aluguel' },
    { name: 'Condomínio' },
    { name: 'Energia Elétrica' },
    { name: 'Água e Saneamento' },
    { name: 'Internet e Telefonia' },
    { name: 'Folha e Pró-labore' },
    { name: 'Impostos e Taxas' },
    { name: 'Materiais e Insumos' },
    { name: 'Manutenção' },
    { name: 'Marketing' },
    { name: 'Software e Sistemas' },
    { name: 'Serviços Terceirizados' },
    { name: 'Outros' },
];
export const REQUIRED_PAYMENT_METHODS: readonly RequiredPaymentMethodDefinition[] = [
    { name: 'Dinheiro', pricingMode: 'cash', supportsInstallments: false, maxInstallments: 1, defaultFeeBps: 0 },
    { name: 'Pix', pricingMode: 'cash', supportsInstallments: false, maxInstallments: 1, defaultFeeBps: 0 },
    { name: 'Cartão de Débito', pricingMode: 'cash', supportsInstallments: false, maxInstallments: 1, defaultFeeBps: 0 },
    { name: 'Cartão de Crédito', pricingMode: 'installment', supportsInstallments: true, maxInstallments: 12, defaultFeeBps: 0 },
] as const;
export const REQUIRED_DEPARTMENTS: readonly RequiredDepartmentDefinition[] = [
    { name: 'Angiologia', description: 'Departamento De Angiologia' },
    { name: 'Cardiologia', description: 'Departamento De Cardiologia' },
    { name: 'Clínica Médica', description: 'Departamento De Clínica Médica' },
    { name: 'Clínico Generalista', description: 'Departamento De Clínico Generalista' },
    { name: 'Dermatologia', description: 'Departamento De Dermatologia' },
    { name: 'Endocrinologia', description: 'Departamento De Endocrinologia' },
    { name: 'Enfermagem', description: 'Departamento De Enfermagem' },
    { name: 'Gastroenterologia', description: 'Departamento De Gastroenterologia' },
    { name: 'Geriatria', description: 'Departamento De Geriatria' },
    { name: 'Ginecologia E Obstetrícia', description: 'Departamento De Ginecologia E Obstetrícia' },
    { name: 'Hematologia', description: 'Departamento De Hematologia' },
    { name: 'Medicina Do Esporte', description: 'Departamento De Medicina Do Esporte' },
    { name: 'Nefrologia', description: 'Departamento De Nefrologia' },
    { name: 'Neurologia', description: 'Departamento De Neurologia' },
    { name: 'Nutrição', description: 'Departamento De Nutrição' },
    { name: 'Odontologia', description: 'Departamento De Odontologia' },
    { name: 'Oftalmologia', description: 'Departamento De Oftalmologia' },
    { name: 'Oncologia', description: 'Departamento De Oncologia' },
    { name: 'Ortopedia', description: 'Departamento De Ortopedia' },
    { name: 'Otorrinolaringologia', description: 'Departamento De Otorrinolaringologia' },
    { name: 'Pediatria', description: 'Departamento De Pediatria' },
    { name: 'Pneumologia', description: 'Departamento De Pneumologia' },
    { name: 'Proctologia', description: 'Departamento De Proctologia' },
    { name: 'Psicologia', description: 'Departamento De Psicologia' },
    { name: 'Psicopedagogia', description: 'Departamento De Psicopedagogia' },
    { name: 'Psiquiatria', description: 'Departamento De Psiquiatria' },
    { name: 'Radiologia', description: 'Departamento De Radiologia' },
    { name: 'Reumatologia', description: 'Departamento De Reumatologia' },
    { name: 'Urologia', description: 'Departamento De Urologia' },
] as const;
const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), schema);
export const seedEnvSchema = z
    .object({
        SEED_SUPER_ADMIN_FIRST_NAME: emptyToUndefined(
            z
                .string()
                .trim()
                .min(2, 'O nome do Super Admin deve ter no mínimo 2 caracteres.')
                .max(100, 'O nome do Super Admin deve ter no máximo 100 caracteres.')
                .default('Admin'),
        ),
        SEED_SUPER_ADMIN_LAST_NAME: emptyToUndefined(
            z
                .string()
                .trim()
                .min(2, 'O sobrenome do Super Admin deve ter no mínimo 2 caracteres.')
                .max(100, 'O sobrenome do Super Admin deve ter no máximo 100 caracteres.')
                .default('Sistema'),
        ),
        SEED_SUPER_ADMIN_EMAIL: emptyToUndefined(emailSchema.optional()),
        SEED_SUPER_ADMIN_PASSWORD: emptyToUndefined(strongPasswordSchema.optional()),
    })
    .superRefine((data, ctx) => {
        const hasEmail = Boolean(data.SEED_SUPER_ADMIN_EMAIL);
        const hasPassword = Boolean(data.SEED_SUPER_ADMIN_PASSWORD);
        if (hasEmail && !hasPassword) {
            ctx.addIssue({
                code: 'custom',
                path: ['SEED_SUPER_ADMIN_PASSWORD'],
                message: 'SEED_SUPER_ADMIN_PASSWORD é obrigatório quando SEED_SUPER_ADMIN_EMAIL é informado.',
            });
        }
        if (!hasEmail && hasPassword) {
            ctx.addIssue({
                code: 'custom',
                path: ['SEED_SUPER_ADMIN_EMAIL'],
                message: 'SEED_SUPER_ADMIN_EMAIL é obrigatório quando SEED_SUPER_ADMIN_PASSWORD é informado.',
            });
        }
    });
export type SeedEnv = z.infer<typeof seedEnvSchema>;
export interface ISeedStore {
    insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]>;
    insertDepartmentsIdempotent(items: readonly RequiredDepartmentDefinition[], createdById?: string | null): Promise<string[]>;
    insertPermissionTemplatesIdempotent(items: readonly RequiredPermissionTemplateDefinition[], createdById?: string | null): Promise<string[]>;
    insertPaymentMethodsIdempotent(items: readonly RequiredPaymentMethodDefinition[], createdById?: string | null): Promise<string[]>;
    insertExpenseCategoriesIdempotent(items: readonly RequiredExpenseCategoryDefinition[], createdById?: string | null): Promise<string[]>;
    findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null>;
    insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null>;
}
export class DrizzleSeedStore implements ISeedStore {
    constructor(private readonly db: DatabaseType) {}
    async insertPermissionsIdempotent(items: readonly RequiredPermissionDefinition[]): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }
        const inserted = await this.db
            .insert(permissions)
            .values(items.map((item) => ({ code: item.code, description: item.description })))
            .onConflictDoNothing({ target: permissions.code })
            .returning({ code: permissions.code });
        return inserted.map((row) => row.code);
    }
    async insertDepartmentsIdempotent(items: readonly RequiredDepartmentDefinition[], createdById: string | null = null): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }
        const inserted = await this.db
            .insert(departments)
            .values(
                items.map((item) => ({
                    name: item.name,
                    description: item.description,
                    createdById,
                })),
            )
            .onConflictDoNothing()
            .returning({ name: departments.name });
        return inserted.map((row) => row.name);
    }
    async insertPermissionTemplatesIdempotent(items: readonly RequiredPermissionTemplateDefinition[], createdById: string | null = null): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }
        return this.db.transaction(async (tx) => {
            const existingRows = await tx.select({ id: permissionTemplates.id, name: permissionTemplates.name }).from(permissionTemplates);
            const existingByName = new Map(existingRows.map((row) => [row.name.trim().toLowerCase(), row.id]));
            const allCodes = [...new Set(items.flatMap((item) => item.permissionCodes))];
            const permissionRows =
                allCodes.length > 0 ? await tx.select({ id: permissions.id, code: permissions.code }).from(permissions).where(inArray(permissions.code, allCodes)) : [];
            const permissionIdByCode = new Map(permissionRows.map((row) => [row.code, row.id]));
            const insertedNames: string[] = [];

            for (const item of items) {
                const normalizedName = item.name.trim().toLowerCase();
                const uniqueCodes = [...new Set(item.permissionCodes)];
                const missingCodes = uniqueCodes.filter((code) => !permissionIdByCode.has(code));
                if (missingCodes.length > 0) {
                    throw new Error(`Modelo de permissões "${item.name}" referencia permissões inexistentes no seed: ${missingCodes.join(', ')}.`);
                }

                const existingTemplateId = existingByName.get(normalizedName);
                if (existingTemplateId) {
                    if (uniqueCodes.length > 0) {
                        await tx
                            .insert(permissionTemplatePermissions)
                            .values(
                                uniqueCodes.map((code) => ({
                                    templateId: existingTemplateId,
                                    permissionId: permissionIdByCode.get(code)!,
                                })),
                            )
                            .onConflictDoNothing();
                    }
                    continue;
                }

                const [created] = await tx
                    .insert(permissionTemplates)
                    .values({
                        name: item.name,
                        description: item.description,
                        createdById,
                    })
                    .onConflictDoNothing()
                    .returning({ id: permissionTemplates.id, name: permissionTemplates.name });

                if (!created) {
                    continue;
                }

                if (uniqueCodes.length > 0) {
                    await tx
                        .insert(permissionTemplatePermissions)
                        .values(
                            uniqueCodes.map((code) => ({
                                templateId: created.id,
                                permissionId: permissionIdByCode.get(code)!,
                            })),
                        )
                        .onConflictDoNothing();
                }

                existingByName.set(normalizedName, created.id);
                insertedNames.push(created.name);
            }

            return insertedNames;
        });
    }

    async insertPaymentMethodsIdempotent(items: readonly RequiredPaymentMethodDefinition[], createdById: string | null = null): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }
        return this.db.transaction(async (tx) => {
            const existingRows = await tx.select({ name: paymentMethods.name }).from(paymentMethods);
            const existingNames = new Set(existingRows.map((row) => row.name.trim().toLowerCase()));
            const insertedNames: string[] = [];

            for (const item of items) {
                const normalized = item.name.trim().toLowerCase();
                if (existingNames.has(normalized)) {
                    continue;
                }

                const [created] = await tx
                    .insert(paymentMethods)
                    .values({
                        name: item.name,
                        pricingMode: item.pricingMode,
                        supportsInstallments: item.supportsInstallments,
                        maxInstallments: item.maxInstallments,
                        defaultFeeBps: item.defaultFeeBps,
                        isActive: true,
                        createdById,
                        updatedById: createdById,
                    })
                    .onConflictDoNothing()
                    .returning({ id: paymentMethods.id, name: paymentMethods.name });

                if (!created) {
                    continue;
                }

                const feeRows = Array.from({ length: item.maxInstallments }, (_, index) => ({
                    paymentMethodId: created.id,
                    installments: index + 1,
                    feeBps: item.defaultFeeBps,
                }));

                await tx.insert(paymentMethodFees).values(feeRows).onConflictDoNothing();
                existingNames.add(normalized);
                insertedNames.push(created.name);
            }

            return insertedNames;
        });
    }
    async insertExpenseCategoriesIdempotent(items: readonly RequiredExpenseCategoryDefinition[], createdById: string | null = null): Promise<string[]> {
        if (items.length === 0) {
            return [];
        }
        const inserted = await this.db
            .insert(expenseCategories)
            .values(
                items.map((item) => ({
                    name: item.name,
                    createdById,
                    updatedById: createdById,
                })),
            )
            .onConflictDoNothing()
            .returning({ name: expenseCategories.name });
        return inserted.map((row) => row.name);
    }
    async findUserByEmail(email: string): Promise<{ id: string; isSuperUser: boolean } | null> {
        const [user] = await this.db.select({ id: users.id, isSuperUser: users.isSuperUser }).from(users).where(eq(users.email, email)).limit(1);
        return user ?? null;
    }
    async insertSuperAdminIdempotent(data: { firstName: string; lastName: string; email: string; passwordHash: string }): Promise<string | null> {
        const [created] = await this.db
            .insert(users)
            .values({
                firstName: data.firstName,
                lastName: data.lastName,
                email: data.email,
                passwordHash: data.passwordHash,
                isEmailConfirmed: true,
                isSuperUser: true,
                isActive: true,
            })
            .onConflictDoNothing({ target: users.email })
            .returning({ id: users.id });
        return created?.id ?? null;
    }
}
export type SuperAdminSeedStatus = 'created' | 'already_exists' | 'skipped_no_credentials' | 'conflict_existing_non_super_admin';
export interface SeedResult {
    permissionsTotal: number;
    permissionsInserted: number;
    insertedPermissionCodes: string[];
    departmentsTotal: number;
    departmentsInserted: number;
    insertedDepartmentNames: string[];
    permissionTemplatesTotal: number;
    permissionTemplatesInserted: number;
    insertedPermissionTemplateNames: string[];
    paymentMethodsTotal: number;
    paymentMethodsInserted: number;
    insertedPaymentMethodNames: string[];
    expenseCategoriesTotal: number;
    expenseCategoriesInserted: number;
    insertedExpenseCategoryNames: string[];
    superAdmin: {
        status: SuperAdminSeedStatus;
        userId?: string;
    };
}
export interface RunSeedDependencies {
    store: ISeedStore;
    hashPassword?: (plainText: string) => Promise<string>;
}
async function seedSuperAdmin(parsedEnv: SeedEnv, store: ISeedStore, hashPassword: (plainText: string) => Promise<string>): Promise<SeedResult['superAdmin']> {
    if (!parsedEnv.SEED_SUPER_ADMIN_EMAIL || !parsedEnv.SEED_SUPER_ADMIN_PASSWORD) {
        return { status: 'skipped_no_credentials' };
    }
    const existingUser = await store.findUserByEmail(parsedEnv.SEED_SUPER_ADMIN_EMAIL);
    if (existingUser) {
        return {
            status: existingUser.isSuperUser ? 'already_exists' : 'conflict_existing_non_super_admin',
            userId: existingUser.id,
        };
    }
    const passwordHash = await hashPassword(parsedEnv.SEED_SUPER_ADMIN_PASSWORD);
    const createdId = await store.insertSuperAdminIdempotent({
        firstName: parsedEnv.SEED_SUPER_ADMIN_FIRST_NAME,
        lastName: parsedEnv.SEED_SUPER_ADMIN_LAST_NAME,
        email: parsedEnv.SEED_SUPER_ADMIN_EMAIL,
        passwordHash,
    });
    if (!createdId) {
        const concurrentUser = await store.findUserByEmail(parsedEnv.SEED_SUPER_ADMIN_EMAIL);
        return {
            status: concurrentUser && !concurrentUser.isSuperUser ? 'conflict_existing_non_super_admin' : 'already_exists',
            userId: concurrentUser?.id,
        };
    }
    return {
        status: 'created',
        userId: createdId,
    };
}
export async function runSeed(
    rawEnv: Record<string, string | undefined>,
    { store, hashPassword = (plain) => argon2.hash(plain, ARGON2_HASH_OPTIONS) }: RunSeedDependencies,
): Promise<SeedResult> {
    const parsedEnv = seedEnvSchema.parse(rawEnv);
    const insertedPermissionCodes = await store.insertPermissionsIdempotent(REQUIRED_PERMISSIONS);
    const superAdmin = await seedSuperAdmin(parsedEnv, store, hashPassword);
    const departmentCreatorId = superAdmin.status === 'created' || superAdmin.status === 'already_exists' ? (superAdmin.userId ?? null) : null;
    const insertedDepartmentNames = await store.insertDepartmentsIdempotent(REQUIRED_DEPARTMENTS, departmentCreatorId);
    const insertedPermissionTemplateNames = await store.insertPermissionTemplatesIdempotent(REQUIRED_PERMISSION_TEMPLATES, departmentCreatorId);
    const insertedPaymentMethodNames = await store.insertPaymentMethodsIdempotent(REQUIRED_PAYMENT_METHODS, departmentCreatorId);
    const insertedExpenseCategoryNames = await store.insertExpenseCategoriesIdempotent(REQUIRED_EXPENSE_CATEGORIES, departmentCreatorId);
    return {
        permissionsTotal: REQUIRED_PERMISSIONS.length,
        permissionsInserted: insertedPermissionCodes.length,
        insertedPermissionCodes,
        departmentsTotal: REQUIRED_DEPARTMENTS.length,
        departmentsInserted: insertedDepartmentNames.length,
        insertedDepartmentNames,
        permissionTemplatesTotal: REQUIRED_PERMISSION_TEMPLATES.length,
        permissionTemplatesInserted: insertedPermissionTemplateNames.length,
        insertedPermissionTemplateNames,
        paymentMethodsTotal: REQUIRED_PAYMENT_METHODS.length,
        paymentMethodsInserted: insertedPaymentMethodNames.length,
        insertedPaymentMethodNames,
        expenseCategoriesTotal: REQUIRED_EXPENSE_CATEGORIES.length,
        expenseCategoriesInserted: insertedExpenseCategoryNames.length,
        insertedExpenseCategoryNames,
        superAdmin,
    };
}
