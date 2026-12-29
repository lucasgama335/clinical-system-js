import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { beforeEach, describe, expect, it } from 'vitest';
import { BudgetContractTemplatesService } from '../budget-contract-templates.service';
import type { CreateBudgetContractTemplateDTO } from '../budget-contract-templates.schemas';
import { InMemoryBudgetContractTemplatesRepository } from './repositories/in-memory-budget-contract-templates.repository';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';

const baseContent: CreateBudgetContractTemplateDTO['content'] = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato %paciente%' }] }],
};

const createPayload: CreateBudgetContractTemplateDTO = {
    name: 'Modelo padrão',
    title: 'Contrato de prestação de serviços',
    content: baseContent,
    allowPatientSignature: true,
    allowProfessionalSignature: false,
    isDefault: false,
};

describe('[UNIT TEST]: Modelos de contrato dos orçamentos - serviço', () => {
    let repo: InMemoryBudgetContractTemplatesRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let service: BudgetContractTemplatesService;

    beforeEach(() => {
        repo = new InMemoryBudgetContractTemplatesRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        service = new BudgetContractTemplatesService(repo, new AuditLogsService(auditRepo));
    });

    it('cria modelo, registra auditoria e lista com busca e paginação', async () => {
        const created = await service.create(createPayload, ACTOR_ID);
        expect(created.name).toBe('Modelo padrão');
        expect(created.allowPatientSignature).toBe(true);
        expect(created.isDefault).toBe(false);
        expect(auditRepo.items[0]).toMatchObject({
            actorId: ACTOR_ID,
            action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_CREATED,
            entityType: 'budget_contract_template',
            entityId: created.id,
        });

        await service.create({ ...createPayload, name: 'Modelo infantil', title: 'Contrato infantil' }, ACTOR_ID);

        const list = await service.list({ page: 1, limit: 1, search: undefined }, ACTOR_ID);
        expect(list.templates).toHaveLength(1);
        expect(list.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

        const searched = await service.list({ page: 1, limit: 20, search: 'infantil' }, ACTOR_ID);
        expect(searched.templates).toHaveLength(1);
        expect(searched.templates[0]?.name).toBe('Modelo infantil');
    });

    it('rejeita nome duplicado case-insensitive e nome com espaços', async () => {
        await service.create(createPayload, ACTOR_ID);

        await expect(
            service.create({ ...createPayload, name: '  MODELO PADRÃO  ' }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('ao definir um novo padrão, desmarca o anterior na mesma operação', async () => {
        const first = await service.create({ ...createPayload, isDefault: true }, ACTOR_ID);
        const second = await service.create(
            { ...createPayload, name: 'Modelo secundário', isDefault: true },
            ACTOR_ID,
        );

        const firstAfter = await service.show(first.id, ACTOR_ID);
        const secondAfter = await service.show(second.id, ACTOR_ID);
        expect(firstAfter.isDefault).toBe(false);
        expect(secondAfter.isDefault).toBe(true);
    });

    it('atualiza modelo respeitando expectedUpdatedAt e nome duplicado', async () => {
        const first = await service.create(createPayload, ACTOR_ID);
        const second = await service.create(
            { ...createPayload, name: 'Outro modelo' },
            ACTOR_ID,
        );

        await expect(
            service.update(first.id, { expectedUpdatedAt: new Date(0).toISOString(), title: 'Novo' }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 409 });

        await expect(
            service.update(first.id, { name: 'outro modelo' }, ACTOR_ID),
        ).rejects.toMatchObject({ statusCode: 409 });

        const updated = await service.update(
            first.id,
            {
                title: 'Contrato atualizado',
                isDefault: true,
                expectedUpdatedAt: first.updatedAt.toISOString(),
            },
            ACTOR_ID,
        );
        expect(updated.title).toBe('Contrato atualizado');
        expect(updated.isDefault).toBe(true);
        expect((await service.show(second.id, ACTOR_ID)).isDefault).toBe(false);
        expect(auditRepo.items.at(-1)).toMatchObject({
            action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_UPDATED,
            entityId: first.id,
        });
    });

    it('exclui modelo definitivamente registrando auditoria e retorna 404 para inexistente', async () => {
        const created = await service.create(createPayload, ACTOR_ID);
        await service.delete(created.id, ACTOR_ID);

        await expect(service.show(created.id, ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.delete(created.id, ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.update(created.id, { title: 'X' }, ACTOR_ID)).rejects.toMatchObject({
            statusCode: 404,
        });
        expect(auditRepo.items.at(-1)).toMatchObject({
            action: AUDIT_ACTIONS.BUDGET_CONTRACT_TEMPLATE_DELETED,
            entityId: created.id,
        });
    });
});
